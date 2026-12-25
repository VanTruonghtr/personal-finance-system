package personalfinance.controller;

import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestClient;
import personalfinance.entity.User;
import personalfinance.entity.VerificationCode;
import personalfinance.repository.UserRepository;
import personalfinance.repository.VerificationCodeRepository;
import personalfinance.security.CurrentUserService;
import personalfinance.security.JwtService;
import personalfinance.service.EmailService;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.*;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {

    private static final String DEFAULT_GOOGLE_CLIENT_ID = "1085737011575-sgf7cottsq07fn9pr15q4oehp6bfusma.apps.googleusercontent.com";
    private static final int MAX_OTP_ATTEMPTS = 5;
    private static final int OTP_RESEND_COOLDOWN_SECONDS = 45;
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final UserRepository userRepository;
    private final VerificationCodeRepository codeRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final CurrentUserService currentUserService;
    private final EmailService emailService;

    @Value("${app.google.client-id:}")
    private String googleClientId;

    @Data
    public static class LoginRequest {
        private String fullName;
        private String email;
        private String password;
        private String otp;
    }

    @Data
    public static class ResetPasswordRequest {
        private String email;
        private String otp;
        private String newPassword;
    }

    @Data
    public static class ChangePasswordRequest {
        private String currentPassword;
        private String newPassword;
    }

    @Data
    public static class GoogleLoginRequest {
        private String credential;
    }

    private boolean matchesPassword(String rawPassword, String storedHash) {
        if (rawPassword == null || storedHash == null) return false;
        return passwordEncoder.matches(rawPassword, storedHash);
    }

    private Map<String, Object> buildAuthResponse(User user, String message) {
        Map<String, Object> body = new LinkedHashMap<>();
        if (message != null) body.put("message", message);
        body.put("token", jwtService.generateToken(user.getEmail()));
        body.put("id", user.getId());
        body.put("email", user.getEmail());
        body.put("fullName", user.getFullName() != null ? user.getFullName() : "Người dùng");
        body.put("role", user.getRole() != null ? user.getRole() : "USER");
        body.put("monthlyBudgetLimit", user.getMonthlyBudgetLimit() != null ? user.getMonthlyBudgetLimit() : 0.0);
        return body;
    }

    private String createAndSaveOtp(String email, String purpose) {
        Optional<VerificationCode> latestOpt = codeRepository.findTopByEmailAndPurposeAndUsedFalseOrderByCreatedAtDesc(email, purpose);
        if (latestOpt.isPresent()) {
            VerificationCode latest = latestOpt.get();
            if (latest.getCreatedAt() != null && latest.getCreatedAt().plusSeconds(OTP_RESEND_COOLDOWN_SECONDS).isAfter(LocalDateTime.now())) {
                throw new IllegalStateException("Vui lòng đợi khoảng 45 giây trước khi yêu cầu gửi lại mã OTP mới");
            }
        }

        List<VerificationCode> oldCodes = codeRepository.findByEmailAndPurposeAndUsedFalse(email, purpose);
        if (!oldCodes.isEmpty()) {
            oldCodes.forEach(c -> c.setUsed(true));
            codeRepository.saveAll(oldCodes);
        }

        String code = String.format("%06d", SECURE_RANDOM.nextInt(1_000_000));
        VerificationCode vc = VerificationCode.builder()
                .email(email)
                .code(code)
                .purpose(purpose)
                .expiresAt(LocalDateTime.now().plusMinutes(10))
                .used(false)
                .attemptCount(0)
                .createdAt(LocalDateTime.now())
                .build();
        codeRepository.save(vc);
        return code;
    }

    private String verifyOtp(String email, String purpose, String inputOtp) {
        if (inputOtp == null || inputOtp.isBlank()) {
            return "Vui lòng nhập mã xác nhận 6 số";
        }
        Optional<VerificationCode> opt = codeRepository.findTopByEmailAndPurposeAndUsedFalseOrderByCreatedAtDesc(email, purpose);
        if (opt.isEmpty()) {
            return "Mã xác nhận không tồn tại hoặc đã được sử dụng";
        }
        VerificationCode vc = opt.get();
        if (vc.getExpiresAt().isBefore(LocalDateTime.now())) {
            vc.setUsed(true);
            codeRepository.save(vc);
            return "Mã xác nhận đã hết hạn. Vui lòng yêu cầu gửi lại mã mới";
        }

        int attempts = vc.getAttemptCount() != null ? vc.getAttemptCount() : 0;
        if (attempts >= MAX_OTP_ATTEMPTS) {
            vc.setUsed(true);
            codeRepository.save(vc);
            return "Mã xác nhận đã bị khóa do nhập sai quá số lần cho phép. Vui lòng gửi lại mã mới";
        }

        if (!vc.getCode().equals(inputOtp.trim())) {
            int nextAttempts = attempts + 1;
            vc.setAttemptCount(nextAttempts);
            if (nextAttempts >= MAX_OTP_ATTEMPTS) {
                vc.setUsed(true);
                codeRepository.save(vc);
                return "Nhập sai quá 5 lần — mã OTP đã bị vô hiệu hóa. Vui lòng yêu cầu gửi lại mã mới";
            }
            codeRepository.save(vc);
            return "Mã xác nhận không chính xác (còn " + (MAX_OTP_ATTEMPTS - nextAttempts) + " lần thử)";
        }
        vc.setUsed(true);
        codeRepository.save(vc);
        return null;
    }

    @PostMapping("/login")
    public ResponseEntity<?> authenticateUser(@RequestBody LoginRequest request) {
        if (request.getEmail() == null || request.getEmail().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Vui lòng nhập email"));
        }
        if (request.getPassword() == null || request.getPassword().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Vui lòng nhập mật khẩu"));
        }

        String email = request.getEmail().trim().toLowerCase(Locale.ROOT);
        Optional<User> userOpt = userRepository.findByEmail(email);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("message", "Email hoặc mật khẩu không chính xác"));
        }

        User user = userOpt.get();
        if (!matchesPassword(request.getPassword(), user.getPasswordHash())) {
            return ResponseEntity.status(401).body(Map.of("message", "Email hoặc mật khẩu không chính xác"));
        }

        return ResponseEntity.ok(buildAuthResponse(user, null));
    }

    @PostMapping("/register/send-otp")
    public ResponseEntity<?> sendRegisterOtp(@RequestBody LoginRequest request) {
        if (request.getEmail() == null || request.getEmail().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Email không được để trống"));
        }
        if (request.getPassword() == null || request.getPassword().length() < 6) {
            return ResponseEntity.badRequest().body(Map.of("message", "Mật khẩu phải có ít nhất 6 ký tự"));
        }

        String email = request.getEmail().trim().toLowerCase(Locale.ROOT);
        if (userRepository.findByEmail(email).isPresent()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Email này đã được đăng ký"));
        }

        try {
            String otp = createAndSaveOtp(email, "REGISTER");
            boolean sent = emailService.sendOtpEmail(email, otp, "REGISTER");
            String msg = sent
                    ? "Đã gửi mã xác nhận 6 số tới email " + email + " (hiệu lực 10 phút)."
                    : "Chưa cấu hình SMTP/Webhook — vui lòng xem mã OTP trên cửa sổ Console Backend để test.";
            return ResponseEntity.ok(Map.of("message", msg, "emailSent", sent));
        } catch (IllegalStateException e) {
            return ResponseEntity.status(429).body(Map.of("message", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không gửi được email xác nhận: " + e.getMessage()));
        }
    }

    @PostMapping("/register/verify")
    @Transactional
    public ResponseEntity<?> verifyAndRegister(@RequestBody LoginRequest request) {
        if (request.getEmail() == null || request.getEmail().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Email không được để trống"));
        }
        if (request.getPassword() == null || request.getPassword().length() < 6) {
            return ResponseEntity.badRequest().body(Map.of("message", "Mật khẩu phải có ít nhất 6 ký tự"));
        }

        String email = request.getEmail().trim().toLowerCase(Locale.ROOT);
        if (userRepository.findByEmail(email).isPresent()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Email này đã tồn tại"));
        }

        String otpError = verifyOtp(email, "REGISTER", request.getOtp());
        if (otpError != null) {
            return ResponseEntity.badRequest().body(Map.of("message", otpError));
        }

        User newUser = new User();
        newUser.setEmail(email);
        newUser.setPasswordHash(passwordEncoder.encode(request.getPassword()));
        newUser.setRole("USER");
        newUser.setFullName(
                (request.getFullName() != null && !request.getFullName().isBlank())
                        ? request.getFullName().trim()
                        : email.split("@")[0]
        );

        User savedUser = userRepository.save(newUser);
        return ResponseEntity.ok(buildAuthResponse(savedUser, "Đăng ký và xác thực email thành công"));
    }

    @PostMapping("/forgot-password")
    public ResponseEntity<?> forgotPassword(@RequestBody Map<String, String> req) {
        String rawEmail = req.get("email");
        if (rawEmail == null || rawEmail.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Vui lòng nhập email đã đăng ký"));
        }

        String email = rawEmail.trim().toLowerCase(Locale.ROOT);
        if (userRepository.findByEmail(email).isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy tài khoản nào với email này"));
        }

        try {
            String otp = createAndSaveOtp(email, "RESET_PASSWORD");
            boolean sent = emailService.sendOtpEmail(email, otp, "RESET_PASSWORD");
            String msg = sent
                    ? "Đã gửi mã đặt lại mật khẩu tới email " + email + " (hiệu lực 10 phút)."
                    : "Chưa cấu hình SMTP/Webhook — vui lòng xem mã OTP trên cửa sổ Console Backend để test.";
            return ResponseEntity.ok(Map.of("message", msg, "emailSent", sent));
        } catch (IllegalStateException e) {
            return ResponseEntity.status(429).body(Map.of("message", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không gửi được email: " + e.getMessage()));
        }
    }

    @PostMapping("/reset-password")
    @Transactional
    public ResponseEntity<?> resetPassword(@RequestBody ResetPasswordRequest req) {
        if (req.getEmail() == null || req.getEmail().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Email không được để trống"));
        }
        if (req.getNewPassword() == null || req.getNewPassword().length() < 6) {
            return ResponseEntity.badRequest().body(Map.of("message", "Mật khẩu mới phải có ít nhất 6 ký tự"));
        }

        String email = req.getEmail().trim().toLowerCase(Locale.ROOT);
        Optional<User> userOpt = userRepository.findByEmail(email);
        if (userOpt.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không tìm thấy tài khoản"));
        }

        String otpError = verifyOtp(email, "RESET_PASSWORD", req.getOtp());
        if (otpError != null) {
            return ResponseEntity.badRequest().body(Map.of("message", otpError));
        }

        User user = userOpt.get();
        user.setPasswordHash(passwordEncoder.encode(req.getNewPassword()));
        userRepository.save(user);

        return ResponseEntity.ok(Map.of("message", "Đặt lại mật khẩu thành công! Bạn có thể đăng nhập bằng mật khẩu mới."));
    }

    @PostMapping("/change-password")
    public ResponseEntity<?> changePassword(@RequestBody ChangePasswordRequest req) {
        User currentUser = currentUserService.getCurrentUser();

        if (req.getCurrentPassword() == null || req.getCurrentPassword().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Vui lòng nhập mật khẩu hiện tại"));
        }
        if (req.getNewPassword() == null || req.getNewPassword().length() < 6) {
            return ResponseEntity.badRequest().body(Map.of("message", "Mật khẩu mới phải có ít nhất 6 ký tự"));
        }
        if (!matchesPassword(req.getCurrentPassword(), currentUser.getPasswordHash())) {
            return ResponseEntity.badRequest().body(Map.of("message", "Mật khẩu hiện tại không chính xác"));
        }
        if (req.getCurrentPassword().equals(req.getNewPassword())) {
            return ResponseEntity.badRequest().body(Map.of("message", "Mật khẩu mới phải khác mật khẩu hiện tại"));
        }

        currentUser.setPasswordHash(passwordEncoder.encode(req.getNewPassword()));
        userRepository.save(currentUser);
        return ResponseEntity.ok(Map.of("message", "Đổi mật khẩu thành công!"));
    }

    @PostMapping("/google")
    @SuppressWarnings("unchecked")
    public ResponseEntity<?> googleLogin(@RequestBody GoogleLoginRequest req) {
        if (req.getCredential() == null || req.getCredential().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Thiếu mã xác thực từ Google"));
        }

        String expectedClientId = (googleClientId != null && !googleClientId.isBlank())
                ? googleClientId.trim()
                : DEFAULT_GOOGLE_CLIENT_ID;

        try {
            SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
            factory.setConnectTimeout(Duration.ofSeconds(5));
            factory.setReadTimeout(Duration.ofSeconds(15));
            RestClient client = RestClient.builder().requestFactory(factory).build();

            Map<String, Object> tokenInfo = client
                    .get()
                    .uri("https://oauth2.googleapis.com/tokeninfo?id_token={token}", req.getCredential().trim())
                    .retrieve()
                    .body(Map.class);

            if (tokenInfo == null || tokenInfo.get("email") == null) {
                return ResponseEntity.status(401).body(Map.of("message", "Token Google không hợp lệ"));
            }

            String aud = String.valueOf(tokenInfo.get("aud"));
            if (!expectedClientId.equals(aud)) {
                return ResponseEntity.status(401).body(Map.of("message", "Google Client ID không khớp"));
            }

            String emailVerified = String.valueOf(tokenInfo.get("email_verified"));
            if (!"true".equalsIgnoreCase(emailVerified)) {
                return ResponseEntity.status(401).body(Map.of("message", "Email Google chưa được xác minh"));
            }

            String email = String.valueOf(tokenInfo.get("email")).trim().toLowerCase(Locale.ROOT);
            String name = tokenInfo.get("name") != null ? String.valueOf(tokenInfo.get("name")).trim() : email.split("@")[0];

            User user = userRepository.findByEmail(email).orElseGet(() -> {
                User created = new User();
                created.setEmail(email);
                created.setFullName(name);
                created.setPasswordHash(passwordEncoder.encode(UUID.randomUUID().toString()));
                created.setRole("USER");
                return userRepository.save(created);
            });

            return ResponseEntity.ok(buildAuthResponse(user, "Đăng nhập Google thành công"));
        } catch (Exception e) {
            return ResponseEntity.status(401).body(Map.of("message", "Xác thực Google thất bại hoặc token đã hết hạn"));
        }
    }

    @GetMapping("/me")
    public ResponseEntity<?> getMyProfile() {
        User currentUser = currentUserService.getCurrentUser();
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("id", currentUser.getId());
        body.put("email", currentUser.getEmail());
        body.put("fullName", currentUser.getFullName() != null ? currentUser.getFullName() : "Người dùng");
        body.put("role", currentUser.getRole() != null ? currentUser.getRole() : "USER");
        body.put("monthlyBudgetLimit", currentUser.getMonthlyBudgetLimit() != null ? currentUser.getMonthlyBudgetLimit() : 0.0);
        return ResponseEntity.ok(body);
    }

    @PutMapping("/profile")
    public ResponseEntity<?> updateProfile(@RequestBody Map<String, Object> req) {
        User currentUser = currentUserService.getCurrentUser();
        if (req.containsKey("fullName") && req.get("fullName") != null) {
            String name = String.valueOf(req.get("fullName")).trim();
            if (name.isEmpty() || name.length() > 120) {
                return ResponseEntity.badRequest().body(Map.of("message", "Họ tên không hợp lệ"));
            }
            currentUser.setFullName(name);
        }
        if (req.containsKey("monthlyBudgetLimit") && req.get("monthlyBudgetLimit") != null) {
            try {
                double limit = Double.parseDouble(String.valueOf(req.get("monthlyBudgetLimit")));
                if (!Double.isFinite(limit) || limit < 0) {
                    return ResponseEntity.badRequest().body(Map.of("message", "Ngân sách tháng không hợp lệ"));
                }
                currentUser.setMonthlyBudgetLimit(Math.round(limit * 100.0) / 100.0);
            } catch (NumberFormatException ignored) {
                return ResponseEntity.badRequest().body(Map.of("message", "Ngân sách tháng không hợp lệ"));
            }
        }
        User saved = userRepository.save(currentUser);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("message", "Cập nhật hồ sơ thành công!");
        body.put("id", saved.getId());
        body.put("email", saved.getEmail());
        body.put("fullName", saved.getFullName());
        body.put("role", saved.getRole() != null ? saved.getRole() : "USER");
        body.put("monthlyBudgetLimit", saved.getMonthlyBudgetLimit() != null ? saved.getMonthlyBudgetLimit() : 0.0);
        return ResponseEntity.ok(body);
    }
}
