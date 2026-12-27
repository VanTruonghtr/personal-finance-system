package personalfinance.service;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import personalfinance.PersonalFinanceBackendApplication;
import personalfinance.entity.Category;
import personalfinance.entity.Wallet;
import personalfinance.repository.CategoryRepository;
import personalfinance.repository.WalletRepository;

import java.text.Normalizer;
import java.time.LocalDate;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
public class ReceiptParseService {

    private final WalletRepository walletRepository;
    private final CategoryRepository categoryRepository;
    private final QuickParseService quickParseService;
    private final GroqAiService groqAiService;
    private final ObjectMapper objectMapper = new ObjectMapper();

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ReceiptParseResult {
        private boolean valid;
        private String error;
        private String type; // EXPENSE | INCOME
        private Double amount;
        private String description;
        private String merchant;
        private String transactionDate; // YYYY-MM-DD
        private String transactionTime; // HH:mm (optional)
        private Long walletId;
        private String walletName;
        private Long categoryId;
        private String categoryName;
        private String sourceEngine; // AI+OCR | OCR_RULES
        private double confidence;
    }

    private static final Pattern TOTAL_KEYWORD_LINE = Pattern.compile(
            "(?i).*(tổng\\s*cộng|tong\\s*cong|thành\\s*tiền|thanh\\s*tien|tổng\\s*thanh\\s*toán|tong\\s*thanh\\s*toan|thanh\\s*toán|thanh\\s*toan|tổng\\s*tiền|tong\\s*tien|số\\s*tiền|so\\s*tien|grand\\s*total|total\\s*amount|\\btotal\\b).*"
    );

    private static final Pattern IGNORE_AMOUNT_LINE = Pattern.compile(
            "(?i).*(tiền\\s*thừa|tien\\s*thua|tiền\\s*khách\\s*đưa|tien\\s*khach\\s*dua|change|số\\s*dư|so\\s*du|balance|số\\s*tài\\s*khoản|stk|mã\\s*gd|ma\\s*gd|mã\\s*giao\\s*dịch|phí\\s*giao\\s*dịch|phi\\s*giao\\s*dich|giảm\\s*giá|giam\\s*gia|khuyến\\s*mãi|khuyen\\s*mai|voucher|chiết\\s*khấu|chiet\\s*khau|discount|ưu\\s*đãi|uu\\s*dai|mst|hotline|đt:|sdt|tel:|thuế\\s*vat|\\bvat\\b).*"
    );

    private static final Pattern SIGNED_BANK_AMOUNT = Pattern.compile(
            "(?<![\\w\\d])([+\\-])\\s*(?:(\\d{1,3}(?:[.,\\s]\\d{3})+)\\s*(?:đ|₫|vnd|vnđ)?|(\\d{4,9})\\s*(?:đ|₫|vnd|vnđ)\\b)",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE
    );

    private static final Pattern FORMATTED_MONEY = Pattern.compile(
            "(?<!\\d)(\\d{1,3}(?:[.,]\\d{3})+)(?:[.,]\\d{1,2})?\\s*(?:đ|₫|vnd|vnđ)?(?!\\d)",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE
    );

    private static final Pattern PLAIN_CURRENCY_MONEY = Pattern.compile(
            "(?<!\\d)(\\d{4,9})\\s*(?:đ|₫|vnd|vnđ)\\b",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE
    );

    private static final Pattern DATE_DDMMYYYY = Pattern.compile(
            "(?<!\\d)(\\d{1,2})[/\\-.](\\d{1,2})[/\\-.](20\\d{2})(?!\\d)"
    );

    private static final Pattern DATE_YYYYMMDD = Pattern.compile(
            "(?<!\\d)(20\\d{2})[/\\-.](\\d{1,2})[/\\-.](\\d{1,2})(?!\\d)"
    );

    private static final Pattern DATE_THEN_TIME = Pattern.compile(
            "(?:\\d{1,2}[/\\-.]\\d{1,2}[/\\-.]20\\d{2}|20\\d{2}[/\\-.]\\d{1,2}[/\\-.]\\d{1,2})[\\s,\\-T]+([01]?\\d|2[0-3])\\s*:\\s*([0-5]\\d)(?:\\s*:\\s*[0-5]\\d)?"
    );

    private static final Pattern TIME_THEN_DATE = Pattern.compile(
            "(?<!\\d)([01]?\\d|2[0-3])\\s*:\\s*([0-5]\\d)(?:\\s*:\\s*[0-5]\\d)?[\\s,\\-]+(?:\\d{1,2}[/\\-.]\\d{1,2}[/\\-.]20\\d{2}|20\\d{2}[/\\-.]\\d{1,2}[/\\-.]\\d{1,2})"
    );

    private static final Pattern TIME_HHMM = Pattern.compile(
            "(?<![\\d:])([01]?\\d|2[0-3])\\s*:\\s*([0-5]\\d)(?:\\s*:\\s*[0-5]\\d)?(?![\\d:])"
    );

    private static final List<String> KNOWN_BRANDS = List.of(
            "Highlands Coffee", "Phúc Long", "The Coffee House", "Starbucks", "Katinat",
            "Co.opmart", "WinMart", "Bách Hóa Xanh", "Circle K", "GS25", "FamilyMart", "AEON",
            "Shopee", "ShopeeFood", "Grab", "GrabFood", "Be", "Xanh SM", "CGV", "Lotte Cinema",
            "Uniqlo", "Guardian", "Pharmacity", "Long Châu", "FPT", "Viettel", "VNPT", "EVN"
    );

    public ReceiptParseResult parseReceiptText(String rawOcrText, Long userId) {
        if (rawOcrText == null || rawOcrText.isBlank()) {
            return ReceiptParseResult.builder()
                    .valid(false)
                    .error("Không đọc được nội dung chữ từ ảnh hóa đơn. Vui lòng chụp rõ nét hơn.")
                    .build();
        }

        String cleanedText = rawOcrText.replace('\u00A0', ' ').trim();
        List<Wallet> activeWallets = walletRepository.findByUserId(userId).stream()
                .filter(w -> !"INACTIVE".equalsIgnoreCase(w.getStatus()))
                .toList();
        List<Category> categories = Category.resolveEffectiveForUser(categoryRepository.findByUserIsNullOrUserId(userId));

        Wallet explicitWallet = detectExplicitWalletFromReceipt(cleanedText, normalizeNoAccent(cleanedText), activeWallets);
        ReceiptParseResult deterministic = deterministicExtract(cleanedText, activeWallets, categories, userId, explicitWallet);

        if (groqAiService.isConfigured()) {
            ReceiptParseResult aiEnhanced = tryGroqExtract(cleanedText, activeWallets, categories, deterministic, explicitWallet);
            if (aiEnhanced != null && aiEnhanced.isValid()) {
                return aiEnhanced;
            }
        }

        return deterministic;
    }

    private ReceiptParseResult deterministicExtract(
            String text,
            List<Wallet> wallets,
            List<Category> categories,
            Long userId,
            Wallet explicitWallet
    ) {
        String[] rawLines = text.split("\\r?\\n");
        List<String> lines = new ArrayList<>();
        for (String l : rawLines) {
            String t = l.trim().replaceAll("\\s+", " ");
            if (!t.isEmpty()) lines.add(t);
        }

        String normAll = normalizeNoAccent(text);
        String detectedType = "EXPENSE";
        if (normAll.contains("nhan tien tu") || normAll.contains("cong tien") || normAll.contains("hoan tien")
                || normAll.contains("bien dong so du: +") || normAll.contains("so tien: +")) {
            detectedType = "INCOME";
        }

        Double amount = null;
        double confidence = 0.65;

        // 1. Lines containing Total / Thành tiền / Số tiền keywords (check line + next line)
        // Checked BEFORE signed amounts so receipt discounts ("-15.000 đ") never override the actual total.
        double bestTotal = 0;
        for (int i = 0; i < lines.size(); i++) {
            String line = lines.get(i);
            if (IGNORE_AMOUNT_LINE.matcher(line).matches()) continue;
            if (TOTAL_KEYWORD_LINE.matcher(line).matches()) {
                Double v = findLargestMoneyOnLine(line);
                if (v == null && i + 1 < lines.size() && !IGNORE_AMOUNT_LINE.matcher(lines.get(i + 1)).matches()) {
                    v = findLargestMoneyOnLine(lines.get(i + 1));
                }
                if (v != null && v > bestTotal) {
                    bestTotal = v;
                }
            }
        }
        if (bestTotal > 0) {
            amount = bestTotal;
            confidence = 0.88;
        }

        // 2. Signed bank transfer slip amount (e.g. "-150.000 VND" or "+250,000 đ")
        if (amount == null) {
            for (String line : lines) {
                if (IGNORE_AMOUNT_LINE.matcher(line).matches()) continue;
                Matcher sm = SIGNED_BANK_AMOUNT.matcher(line);
                while (sm.find()) {
                    String numPart = sm.group(2) != null ? sm.group(2) : sm.group(3);
                    if (numPart == null) continue;
                    double val = parseDigits(numPart);
                    if (isPlausibleVnd(val)) {
                        amount = val;
                        detectedType = "+".equals(sm.group(1)) ? "INCOME" : "EXPENSE";
                        confidence = 0.9;
                        break;
                    }
                }
                if (amount != null) break;
            }
        }

        // 3. Fallback: largest formatted money across non-ignored lines
        if (amount == null) {
            double maxVal = 0;
            for (String line : lines) {
                if (IGNORE_AMOUNT_LINE.matcher(line).matches()) continue;
                Double v = findLargestMoneyOnLine(line);
                if (v != null && v > maxVal) {
                    maxVal = v;
                }
            }
            if (maxVal > 0) {
                amount = maxVal;
                confidence = 0.72;
            }
        }

        // Extract Date & Time
        LocalDate today = LocalDate.now(PersonalFinanceBackendApplication.VN_ZONE);
        LocalDate txDate = extractDate(text, today);
        String txTime = extractTime(text, lines);

        // Extract Merchant & Content
        String merchant = detectMerchant(text, lines);
        String contentNote = extractTransferNote(lines);
        String description;
        if (contentNote != null && !contentNote.isBlank()) {
            description = merchant != null && !normalizeNoAccent(contentNote).contains(normalizeNoAccent(merchant))
                    ? merchant + " - " + contentNote
                    : contentNote;
        } else if (merchant != null) {
            description = "Hóa đơn " + merchant;
        } else {
            description = pickCleanHeaderLine(lines);
        }
        if (description == null || description.isBlank()) {
            description = "Thanh toán hóa đơn";
        }
        if (description.length() > 140) {
            description = description.substring(0, 140).trim();
        }

        // Detect Wallet from receipt/bank slip keywords (fallback to first active wallet only if unspecified)
        Wallet matchedWallet = explicitWallet != null
                ? explicitWallet
                : (wallets.isEmpty() ? null : wallets.get(0));

        // Detect Category via QuickParseService intelligence
        QuickParseService.QuickParseResult qp = quickParseService.parseForUser(
                description + " " + (amount != null ? Math.round(amount) : 50000),
                userId
        );

        Category matchedCat = null;
        if (qp.getCategoryId() != null) {
            String finalType = detectedType;
            matchedCat = categories.stream()
                    .filter(c -> c.getId().equals(qp.getCategoryId()) && finalType.equalsIgnoreCase(c.getType()))
                    .findFirst()
                    .orElse(null);
        }
        if (matchedCat == null) {
            String finalType = detectedType;
            matchedCat = categories.stream()
                    .filter(c -> finalType.equalsIgnoreCase(c.getType()))
                    .findFirst()
                    .orElse(null);
        }

        if (amount == null || amount <= 0) {
            return ReceiptParseResult.builder()
                    .valid(false)
                    .error("Chưa nhận diện rõ tổng số tiền trên ảnh. Bạn có thể nhập hoặc sửa nhanh bên dưới.")
                    .type(detectedType)
                    .description(description)
                    .merchant(merchant)
                    .transactionDate(txDate.toString())
                    .transactionTime(txTime)
                    .walletId(matchedWallet != null ? matchedWallet.getId() : null)
                    .walletName(matchedWallet != null ? matchedWallet.getName() : null)
                    .categoryId(matchedCat != null ? matchedCat.getId() : null)
                    .categoryName(matchedCat != null ? matchedCat.getName() : null)
                    .sourceEngine("OCR_RULES")
                    .confidence(0.35)
                    .build();
        }

        return ReceiptParseResult.builder()
                .valid(true)
                .type(detectedType)
                .amount(amount)
                .description(description)
                .merchant(merchant)
                .transactionDate(txDate.toString())
                .transactionTime(txTime)
                .walletId(matchedWallet != null ? matchedWallet.getId() : null)
                .walletName(matchedWallet != null ? matchedWallet.getName() : null)
                .categoryId(matchedCat != null ? matchedCat.getId() : null)
                .categoryName(matchedCat != null ? matchedCat.getName() : null)
                .sourceEngine("OCR_RULES")
                .confidence(confidence)
                .build();
    }

    private ReceiptParseResult tryGroqExtract(
            String ocrText,
            List<Wallet> wallets,
            List<Category> categories,
            ReceiptParseResult fallback,
            Wallet explicitWallet
    ) {
        try {
            List<String> catNames = categories.stream()
                    .map(c -> c.getId() + ":" + c.getType() + ":" + c.getName())
                    .toList();
            List<String> walletNames = wallets.stream()
                    .map(w -> w.getId() + ":" + w.getName())
                    .toList();
            String todayStr = LocalDate.now(PersonalFinanceBackendApplication.VN_ZONE).toString();

            String sys = "Bạn là bộ trích xuất hóa đơn & biên lai chuyển khoản Việt Nam chính xác. "
                    + "Chỉ trả về DUY NHẤT 1 JSON object hợp lệ (không markdown, không giải thích) với các khóa: "
                    + "{\"type\":\"EXPENSE|INCOME\",\"amount\":number,\"description\":\"string ngắn gọn tiếng Việt có dấu\","
                    + "\"merchant\":\"string\",\"transactionDate\":\"YYYY-MM-DD\",\"transactionTime\":\"HH:mm\"|null,\"categoryId\":number|null,\"walletId\":number|null}. "
                    + "Ưu tiên dòng Tổng cộng / Thành tiền / Số tiền giao dịch (bỏ qua tiền khách đưa, tiền thừa, phí giao dịch, số tài khoản, SĐT, mã GD). "
                    + "Nếu hóa đơn có ghi giờ (VD 18:14, 21:30) thì trích transactionTime dạng HH:mm; nếu không có thì trả null. "
                    + "Sửa lỗi chính tả OCR phổ biến của thương hiệu Việt Nam (VD: 'BACH Hoa YAN'/'BACH HOA ANH' -> 'Bách Hóa Xanh', 'WoWo'/'MoM0' -> 'MoMo'). "
                    + "Đối với description, ưu tiên dòng Nội dung chuyển khoản hoặc tên cửa hàng; tuyệt đối không dùng dòng Phí giao dịch làm mô tả. "
                    + "Đối với walletId, kiểm tra kỹ dòng Thanh toán / Phương thức / Tài khoản nguồn (VD: MoMo, ZaloPay, Vietcombank, Tiền mặt); nếu không ghi rõ thì trả null. "
                    + "Nếu không rõ ngày thì dùng " + todayStr + ". "
                    + "Danh mục hợp lệ (id:type:name): " + catNames + ". "
                    + "Ví hợp lệ (id:name): " + walletNames + ".";

            String clipped = ocrText.length() > 3000 ? ocrText.substring(0, 3000) : ocrText;
            GroqAiService.AiReply reply = groqAiService.chat(sys, List.of(), "Văn bản OCR hóa đơn:\n" + clipped);
            if (!reply.isFromGroq() || reply.getAnswer() == null) return null;

            String jsonRaw = reply.getAnswer().trim();
            int start = jsonRaw.indexOf('{');
            int end = jsonRaw.lastIndexOf('}');
            if (start < 0 || end <= start) return null;
            JsonNode node = objectMapper.readTree(jsonRaw.substring(start, end + 1));

            double amt = node.path("amount").asDouble(0);
            if (!Double.isFinite(amt) || amt < 1000 || amt > 5_000_000_000.0) {
                amt = fallback.getAmount() != null ? fallback.getAmount() : 0;
            }
            if (amt <= 0) return null;

            String type = "INCOME".equalsIgnoreCase(node.path("type").asText("EXPENSE")) ? "INCOME" : "EXPENSE";
            String desc = node.path("description").asText("").trim();
            if (desc.isEmpty()) desc = fallback.getDescription();

            String dateStr = node.path("transactionDate").asText("").trim();
            LocalDate parsedDate = fallback.getTransactionDate() != null
                    ? LocalDate.parse(fallback.getTransactionDate())
                    : LocalDate.now(PersonalFinanceBackendApplication.VN_ZONE);
            try {
                if (dateStr.matches("^20\\d{2}-\\d{2}-\\d{2}$")) {
                    LocalDate candidate = LocalDate.parse(dateStr);
                    if (!candidate.isAfter(LocalDate.now(PersonalFinanceBackendApplication.VN_ZONE).plusDays(2))
                            && !candidate.isBefore(LocalDate.of(2020, 1, 1))) {
                        parsedDate = candidate;
                    }
                }
            } catch (Exception ignored) {
            }

            String parsedTime = fallback.getTransactionTime();
            if (node.hasNonNull("transactionTime")) {
                String rawTime = node.get("transactionTime").asText("").trim();
                Matcher tm = TIME_HHMM.matcher(rawTime);
                if (rawTime.matches("^([01]?\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d)?$") && tm.find()) {
                    parsedTime = formatHHmm(tm.group(1), tm.group(2));
                }
            }

            Long catId = parseOptionalLong(node.get("categoryId"));
            Category matchedCat = null;
            if (catId != null) {
                Long cid = catId;
                matchedCat = categories.stream()
                        .filter(c -> c.getId().equals(cid) && type.equalsIgnoreCase(c.getType()))
                        .findFirst()
                        .orElse(null);
            }
            if (matchedCat == null && fallback.getCategoryId() != null) {
                matchedCat = categories.stream()
                        .filter(c -> c.getId().equals(fallback.getCategoryId()) && type.equalsIgnoreCase(c.getType()))
                        .findFirst()
                        .orElse(null);
            }
            if (matchedCat == null) {
                matchedCat = categories.stream().filter(c -> type.equalsIgnoreCase(c.getType())).findFirst().orElse(null);
            }

            Wallet matchedWallet = explicitWallet;
            if (matchedWallet == null) {
                Long wId = parseOptionalLong(node.get("walletId"));
                if (wId != null) {
                    Long wid = wId;
                    matchedWallet = wallets.stream().filter(w -> w.getId().equals(wid)).findFirst().orElse(null);
                }
            }
            if (matchedWallet == null && fallback.getWalletId() != null) {
                matchedWallet = wallets.stream().filter(w -> w.getId().equals(fallback.getWalletId())).findFirst().orElse(null);
            }
            if (matchedWallet == null && !wallets.isEmpty()) {
                matchedWallet = wallets.get(0);
            }

            return ReceiptParseResult.builder()
                    .valid(true)
                    .type(type)
                    .amount((double) Math.round(amt))
                    .description(desc)
                    .merchant(node.path("merchant").asText(fallback.getMerchant()))
                    .transactionDate(parsedDate.toString())
                    .transactionTime(parsedTime)
                    .walletId(matchedWallet != null ? matchedWallet.getId() : null)
                    .walletName(matchedWallet != null ? matchedWallet.getName() : null)
                    .categoryId(matchedCat != null ? matchedCat.getId() : null)
                    .categoryName(matchedCat != null ? matchedCat.getName() : null)
                    .sourceEngine("AI+OCR")
                    .confidence(0.95)
                    .build();
        } catch (Exception e) {
            return null;
        }
    }

    private static Double findLargestMoneyOnLine(String line) {
        double best = 0;
        Matcher fm = FORMATTED_MONEY.matcher(line);
        while (fm.find()) {
            double v = parseDigits(fm.group(1));
            if (isPlausibleVnd(v) && v > best) best = v;
        }
        Matcher pm = PLAIN_CURRENCY_MONEY.matcher(line);
        while (pm.find()) {
            double v = parseDigits(pm.group(1));
            if (isPlausibleVnd(v) && v > best) best = v;
        }
        return best > 0 ? best : null;
    }

    private static double parseDigits(String s) {
        String digits = s.replaceAll("\\D", "");
        if (digits.isEmpty() || digits.length() > 11) return 0;
        return Double.parseDouble(digits);
    }

    private static Long parseOptionalLong(JsonNode n) {
        if (n == null || n.isNull()) return null;
        if (n.isIntegralNumber()) return n.asLong();
        if (n.isString()) {
            String t = n.asText("").trim();
            if (t.matches("^\\d{1,15}$")) {
                try {
                    return Long.parseLong(t);
                } catch (NumberFormatException ignored) {
                    return null;
                }
            }
        }
        return null;
    }

    private static boolean isPlausibleVnd(double v) {
        return v >= 1_000 && v <= 2_000_000_000;
    }

    private static LocalDate extractDate(String text, LocalDate today) {
        Matcher m1 = DATE_DDMMYYYY.matcher(text);
        while (m1.find()) {
            try {
                int d = Integer.parseInt(m1.group(1));
                int m = Integer.parseInt(m1.group(2));
                int y = Integer.parseInt(m1.group(3));
                LocalDate candidate = LocalDate.of(y, m, d);
                if (!candidate.isAfter(today.plusDays(1)) && !candidate.isBefore(LocalDate.of(2020, 1, 1))) {
                    return candidate;
                }
            } catch (Exception ignored) {
            }
        }
        Matcher m2 = DATE_YYYYMMDD.matcher(text);
        while (m2.find()) {
            try {
                int y = Integer.parseInt(m2.group(1));
                int m = Integer.parseInt(m2.group(2));
                int d = Integer.parseInt(m2.group(3));
                LocalDate candidate = LocalDate.of(y, m, d);
                if (!candidate.isAfter(today.plusDays(1)) && !candidate.isBefore(LocalDate.of(2020, 1, 1))) {
                    return candidate;
                }
            } catch (Exception ignored) {
            }
        }
        return today;
    }

    private static String extractTime(String text, List<String> lines) {
        // 1. Time directly adjacent to a date (most reliable)
        Matcher m1 = DATE_THEN_TIME.matcher(text);
        if (m1.find()) return formatHHmm(m1.group(1), m1.group(2));

        Matcher m2 = TIME_THEN_DATE.matcher(text);
        if (m2.find()) return formatHHmm(m2.group(1), m2.group(2));

        // 2. Time on lines with time/date keywords
        for (String line : lines) {
            String nl = normalizeNoAccent(line);
            if (nl.contains("gio") || nl.contains("thoi gian") || nl.contains("ngay")
                    || nl.contains("luc ") || nl.contains("time") || nl.contains("date")) {
                Matcher tm = TIME_HHMM.matcher(line);
                if (tm.find()) return formatHHmm(tm.group(1), tm.group(2));
            }
        }

        // 3. Standalone HH:mm (ignoring phone/barcode/VAT lines)
        for (String line : lines) {
            String nl = normalizeNoAccent(line);
            if (nl.contains("hotline") || nl.contains("sdt") || nl.contains("tel:") || nl.contains("dt:") || nl.contains("mst")) {
                continue;
            }
            Matcher tm = TIME_HHMM.matcher(line);
            if (tm.find()) return formatHHmm(tm.group(1), tm.group(2));
        }
        return null;
    }

    private static String formatHHmm(String h, String m) {
        int hour = Integer.parseInt(h);
        int minute = Integer.parseInt(m);
        return String.format("%02d:%02d", hour, minute);
    }

    private static String detectMerchant(String fullText, List<String> lines) {
        String normFull = normalizeNoAccent(fullText);
        if (normFull.contains("bach hoa") || normFull.contains("bhx-")) {
            return "Bách Hóa Xanh";
        }
        for (String brand : KNOWN_BRANDS) {
            if (normFull.contains(normalizeNoAccent(brand))) {
                return brand;
            }
        }
        for (int i = 0; i < Math.min(4, lines.size()); i++) {
            String l = lines.get(i);
            String nl = normalizeNoAccent(l);
            if (l.length() >= 4 && l.length() <= 45
                    && !nl.contains("hoa don") && !nl.contains("giao dich") && !nl.contains("thanh cong")
                    && !l.matches(".*\\d{5,}.*")) {
                return l;
            }
        }
        return null;
    }

    private static String extractTransferNote(List<String> lines) {
        for (int i = 0; i < lines.size(); i++) {
            String nl = normalizeNoAccent(lines.get(i));
            if (nl.startsWith("noi dung") || nl.startsWith("loi nhan") || nl.startsWith("dien giai")) {
                String line = lines.get(i);
                int colon = line.indexOf(':');
                if (colon >= 0 && colon + 1 < line.length()) {
                    String after = line.substring(colon + 1).trim();
                    if (!after.isEmpty()) return after;
                }
                if (i + 1 < lines.size()) {
                    return lines.get(i + 1).trim();
                }
            }
        }
        return null;
    }

    private static String pickCleanHeaderLine(List<String> lines) {
        for (String l : lines) {
            if (l.length() >= 4 && l.length() <= 60 && !l.matches("^[\\d\\W]+$")) {
                return l;
            }
        }
        return "Thanh toán hóa đơn";
    }

    private static Wallet detectExplicitWalletFromReceipt(String rawText, String normAll, List<Wallet> wallets) {
        if (wallets.isEmpty()) return null;

        // 1. Prioritize explicit payment / source account lines
        String[] lines = rawText.split("\\r?\\n");
        for (String rawLine : lines) {
            String nl = normalizeNoAccent(rawLine);
            if (nl.contains("thanh toan") || nl.contains("phuong thuc") || nl.contains("tai khoan nguon")
                    || nl.contains("nguon tien") || nl.contains("hinh thuc") || nl.startsWith("vi ")
                    || nl.contains("thanh toan:")) {
                Wallet m = matchWalletInNormalizedText(nl, wallets);
                if (m != null) return m;
            }
        }

        // 2. Fallback: scan entire OCR text excluding beneficiary lines
        StringBuilder filtered = new StringBuilder();
        for (String rawLine : lines) {
            String nl = normalizeNoAccent(rawLine);
            if (nl.contains("ngan hang nhan") || nl.contains("nguoi thu huong")
                    || nl.contains("tai khoan nhan") || nl.contains("den tai khoan")) {
                continue;
            }
            filtered.append(nl).append('\n');
        }
        String scanText = filtered.length() > 0 ? filtered.toString() : normAll;
        return matchWalletInNormalizedText(scanText, wallets);
    }

    private static Wallet matchWalletInNormalizedText(String normText, List<Wallet> wallets) {
        // Check e-wallets and banks BEFORE cash so "Thanh toán: MoMo" never loses to cash
        for (Wallet w : wallets) {
            if ("CASH".equalsIgnoreCase(w.getType())) continue;
            if (walletMatchesText(w, normText)) return w;
        }
        for (Wallet w : wallets) {
            if (!"CASH".equalsIgnoreCase(w.getType())) continue;
            if (normText.contains("tien mat") || normText.contains("cash")) return w;
        }
        return null;
    }

    private static boolean walletMatchesText(Wallet w, String normText) {
        String wn = normalizeNoAccent(w.getName());
        if (wn.isEmpty()) return false;
        if (normText.contains(wn)) return true;

        String core = wn.replaceFirst("^(vi|tai khoan|tk)\\s+", "").trim();
        if (core.length() >= 3 && !core.equals("ca nhan") && !core.equals("cash") && normText.contains(core)) {
            return true;
        }
        if (wn.contains("momo")) {
            return normText.contains("momo") || normText.contains("mo mo")
                    || normText.contains("m0mo") || normText.contains("mom0")
                    || normText.contains("wowo") || normText.contains("womo") || normText.contains("mowo");
        }
        if (wn.contains("zalo")) {
            return normText.contains("zalopay") || normText.contains("zalo pay") || normText.contains("zal0pay");
        }
        if (wn.contains("vietcombank") || wn.contains("vcb")) {
            return normText.contains("vietcombank") || normText.contains("vcb") || normText.contains("digibank");
        }
        return false;
    }

    private static String normalizeNoAccent(String s) {
        if (s == null) return "";
        String norm = Normalizer.normalize(s, Normalizer.Form.NFD)
                .replaceAll("\\p{InCombiningDiacriticalMarks}+", "")
                .replace('đ', 'd')
                .replace('Đ', 'D');
        return norm.toLowerCase(Locale.ROOT).trim();
    }
}
