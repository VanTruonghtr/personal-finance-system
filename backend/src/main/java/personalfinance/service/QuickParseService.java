package personalfinance.service;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import personalfinance.PersonalFinanceBackendApplication;
import personalfinance.entity.Category;
import personalfinance.entity.CategoryRule;
import personalfinance.entity.Wallet;
import personalfinance.repository.CategoryRepository;
import personalfinance.repository.CategoryRuleRepository;
import personalfinance.repository.WalletRepository;

import java.text.Normalizer;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
public class QuickParseService {

    private final WalletRepository walletRepository;
    private final CategoryRepository categoryRepository;
    private final CategoryRuleRepository categoryRuleRepository;

    private static final Pattern EXPLICIT_DATE_PATTERN = Pattern.compile(
            "(?i)(?:\\bng[aà]y\\s+)?\\b(\\d{1,2})[/-](\\d{1,2})(?:[/-](\\d{2,4}))?\\b"
    );

    private static final Pattern AMOUNT_PATTERN = Pattern.compile(
            "(?i)(?:^|\\s)([+-]?\\d+(?:[.,]\\d+)*)\\s*(tỷ|ty|triệu|trieu|tr|m|ngàn|ngan|nghìn|nghin|k|đ|d|vnd|vnđ)?(\\d{1,3})?(?=\\s|$)"
    );

    private static final List<String> INCOME_HINTS = List.of(
            "luong", "thuong", "thu nhap", "nhan tien", "hoan tien", "lai suat",
            "co tuc", "freelance", "ban hang", "duoc cho", "li xi", "hoc bong", "tro cap"
    );

    private static final Map<String, List<String>> BUILTIN_CATEGORY_HINTS = new LinkedHashMap<>();
    static {
        BUILTIN_CATEGORY_HINTS.put("an uong", List.of("an", "com", "pho", "bun", "tra sua", "cafe", "ca phe", "coffee", "an sang", "an trua", "an toi", "nhau", "pizza", "banh mi", "highlands", "starbucks", "kfc", "lotteria", "grabfood", "shopeefood"));
        BUILTIN_CATEGORY_HINTS.put("di chuyen", List.of("grab", "be", "xanh sm", "taxi", "xang", "do xang", "gui xe", "ve xe", "bus", "xe buyt", "ve may bay", "tau", "sua xe", "rua xe"));
        BUILTIN_CATEGORY_HINTS.put("nha o", List.of("tien nha", "tien tro", "thue nha", "dien", "nuoc", "internet", "wifi", "dien thoai", "cuoc", "hoa don", "gas", "chung cu"));
        BUILTIN_CATEGORY_HINTS.put("mua sam", List.of("shopee", "lazada", "tiki", "tiktok shop", "quan ao", "giay", "sieu thi", "bach hoa xanh", "winmart", "coopmart", "aeon", "mua"));
        BUILTIN_CATEGORY_HINTS.put("giai tri", List.of("phim", "cgv", "lotte", "netflix", "spotify", "game", "du lich", "karaoke", "bida", "concert"));
        BUILTIN_CATEGORY_HINTS.put("suc khoe", List.of("thuoc", "kham benh", "benh vien", "nha khoa", "gym", "the thao", "hoc phi", "sach", "khoa hoc", "tieng anh"));
        BUILTIN_CATEGORY_HINTS.put("luong", List.of("luong", "thuong", "freelance", "hoc bong", "hoan tien"));
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class QuickParseResult {
        private boolean valid;
        private String error;
        private String rawInput;
        private String type; // EXPENSE | INCOME
        private Double amount;
        private String description;
        private Long walletId;
        private String walletName;
        private Long categoryId;
        private String categoryName;
        private String categoryColor;
        private String matchedRule;
        private String transactionDate;
        private String dateLabel;
    }

    public QuickParseResult parseForUser(String rawInput, Long userId) {
        List<Wallet> wallets = walletRepository.findByUserId(userId);
        List<Category> categories = Category.resolveEffectiveForUser(categoryRepository.findByUserIsNullOrUserId(userId));
        List<CategoryRule> rules = categoryRuleRepository.findByUserIdOrderByPriorityDescIdDesc(userId);
        return parse(rawInput, wallets, categories, rules);
    }

    public QuickParseResult parse(String rawInput, List<Wallet> wallets, List<Category> categories, List<CategoryRule> rules) {
        if (rawInput == null || rawInput.trim().isEmpty()) {
            return QuickParseResult.builder()
                    .valid(false)
                    .rawInput(rawInput)
                    .error("Vui lòng nhập nội dung giao dịch (VD: Ăn trưa 45k ví Momo)")
                    .build();
        }

        List<Wallet> activeWallets = wallets == null ? List.of() : wallets.stream()
                .filter(w -> w != null && (w.getStatus() == null || "ACTIVE".equalsIgnoreCase(w.getStatus())))
                .toList();

        String origText = rawInput.trim();
        LocalDate today = LocalDate.now(PersonalFinanceBackendApplication.VN_ZONE);
        LocalDate parsedDate = today;
        String dateLabel = null;
        String workingText = origText;

        Matcher dateMatcher = EXPLICIT_DATE_PATTERN.matcher(origText);
        if (dateMatcher.find()) {
            try {
                int d = Integer.parseInt(dateMatcher.group(1));
                int m = Integer.parseInt(dateMatcher.group(2));
                String yRaw = dateMatcher.group(3);
                int y = today.getYear();
                if (yRaw != null) {
                    y = Integer.parseInt(yRaw);
                    if (y < 100) y += 2000;
                }
                parsedDate = LocalDate.of(y, m, d);
                dateLabel = parsedDate.format(DateTimeFormatter.ofPattern("dd/MM/yyyy"));
                workingText = (origText.substring(0, dateMatcher.start()) + " " + origText.substring(dateMatcher.end()))
                        .replaceAll("\\s+", " ").trim();
            } catch (DateTimeException | NumberFormatException ignored) {
            }
        }

        Matcher matcher = AMOUNT_PATTERN.matcher(workingText);
        Double parsedAmount = null;
        int matchStart = -1;
        int matchEnd = -1;
        boolean explicitPlus = false;
        boolean explicitMinus = false;

        while (matcher.find()) {
            String numStr = matcher.group(1);
            String unit = matcher.group(2);
            String minor = matcher.group(3);
            if (minor != null && !minor.isEmpty() && (unit == null || unit.isBlank() || numStr.contains(".") || numStr.contains(","))) {
                continue;
            }
            double candidate = parseVietnameseAmount(numStr, unit, minor);
            if (candidate <= 0) continue;

            boolean hasUnit = unit != null && !unit.isBlank();
            if (parsedAmount == null || hasUnit || candidate >= 1000) {
                parsedAmount = candidate;
                matchStart = matcher.start();
                matchEnd = matcher.end();
                explicitPlus = numStr.startsWith("+");
                explicitMinus = numStr.startsWith("-");
                if (hasUnit) break;
            }
        }

        if (parsedAmount == null || parsedAmount <= 0) {
            return QuickParseResult.builder()
                    .valid(false)
                    .rawInput(origText)
                    .error("Không nhận diện được số tiền (VD: 45k, 1tr5, 250000)")
                    .build();
        }

        String normalized = normalize(workingText);
        WalletMatch walletMatch = matchWallet(normalized, activeWallets);

        String type = "EXPENSE";
        boolean explicitIncome = false;
        if (explicitPlus) {
            type = "INCOME";
            explicitIncome = true;
        } else if (!explicitMinus) {
            for (String hint : INCOME_HINTS) {
                if (containsWordOrPhrase(normalized, hint)) {
                    type = "INCOME";
                    explicitIncome = true;
                    break;
                }
            }
        }

        CategoryMatch catMatch = matchCategory(normalized, type, explicitIncome, categories, rules);
        if (catMatch != null && catMatch.category != null && catMatch.category.getType() != null
                && !explicitPlus && !explicitMinus && !explicitIncome) {
            type = catMatch.category.getType();
        }

        String datePhrase = null;
        if (dateLabel == null) {
            if (containsWordOrPhrase(normalized, "hom kia")) {
                parsedDate = today.minusDays(2);
                dateLabel = "Hôm kia";
                datePhrase = "hom kia";
            } else if (containsWordOrPhrase(normalized, "hom qua")) {
                parsedDate = today.minusDays(1);
                dateLabel = "Hôm qua";
                datePhrase = "hom qua";
            } else if (containsWordOrPhrase(normalized, "hom nay")) {
                datePhrase = "hom nay";
            }
        }

        String description = buildCleanDescription(workingText, matchStart, matchEnd, walletMatch, datePhrase);

        Wallet matchedWallet = walletMatch != null ? walletMatch.wallet() : null;
        if (matchedWallet == null && !activeWallets.isEmpty()) {
            matchedWallet = activeWallets.get(0);
        }

        return QuickParseResult.builder()
                .valid(true)
                .rawInput(origText)
                .type(type)
                .amount(parsedAmount)
                .description(description.isEmpty() ? origText : description)
                .walletId(matchedWallet != null ? matchedWallet.getId() : null)
                .walletName(matchedWallet != null ? matchedWallet.getName() : null)
                .categoryId(catMatch != null && catMatch.category != null ? catMatch.category.getId() : null)
                .categoryName(catMatch != null && catMatch.category != null ? catMatch.category.getName() : null)
                .categoryColor(catMatch != null && catMatch.category != null ? catMatch.category.getColor() : null)
                .matchedRule(catMatch != null ? catMatch.reason : null)
                .transactionDate(parsedDate.toString())
                .dateLabel(dateLabel)
                .build();
    }

    public Category matchCategoryOnly(String description, String type, List<Category> categories, List<CategoryRule> rules) {
        boolean strictType = type != null && !type.isBlank();
        CategoryMatch match = matchCategory(normalize(description), type, strictType, categories, rules);
        return match != null ? match.category : null;
    }

    public double parseVietnameseAmount(String rawNumber, String rawUnit) {
        return parseVietnameseAmount(rawNumber, rawUnit, null);
    }

    public double parseVietnameseAmount(String rawNumber, String rawUnit, String rawMinorDigits) {
        if (rawNumber == null || rawNumber.isBlank()) return 0;
        String clean = rawNumber.replace("+", "").replace("-", "").trim();
        String unit = rawUnit == null ? "" : normalize(rawUnit);

        double multiplier = 1.0;
        boolean isKUnit = false;
        if (unit.equals("k") || unit.equals("ngan") || unit.equals("nghin")) {
            multiplier = 1_000.0;
            isKUnit = true;
        } else if (unit.equals("tr") || unit.equals("trieu") || unit.equals("m")) {
            multiplier = 1_000_000.0;
        } else if (unit.equals("ty")) {
            multiplier = 1_000_000_000.0;
        }

        try {
            double value;
            if (multiplier > 1.0) {
                if (rawMinorDigits != null && !rawMinorDigits.isEmpty()) {
                    double major = Double.parseDouble(clean);
                    double frac = Double.parseDouble(rawMinorDigits) / Math.pow(10.0, rawMinorDigits.length());
                    value = (major + frac) * multiplier;
                } else if (isKUnit && clean.matches("\\d{1,3}(?:[.,]\\d{3})+")) {
                    // VD: "1.500k" -> 1,500 * 1,000 = 1,500,000
                    String digits = clean.replace(".", "").replace(",", "");
                    value = Double.parseDouble(digits) * multiplier;
                } else {
                    String decimalStr = clean.replace(",", ".");
                    int firstDot = decimalStr.indexOf('.');
                    int lastDot = decimalStr.lastIndexOf('.');
                    if (firstDot >= 0 && firstDot != lastDot) {
                        return 0;
                    }
                    value = Double.parseDouble(decimalStr) * multiplier;
                }
            } else {
                if (clean.matches("\\d+")) {
                    value = Double.parseDouble(clean);
                } else if (clean.matches("\\d{1,3}(?:[.,]\\d{3})+")) {
                    String digits = clean.replace(".", "").replace(",", "");
                    value = Double.parseDouble(digits);
                } else {
                    return 0;
                }
            }
            return Double.isFinite(value) ? Math.round(value) : 0;
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    private record WalletMatch(Wallet wallet, String matchedPhrase) {}

    private WalletMatch matchWallet(String normalizedText, List<Wallet> wallets) {
        if (wallets == null || wallets.isEmpty()) return null;
        Wallet best = null;
        String bestPhrase = null;
        int bestLen = 0;

        for (Wallet w : wallets) {
            if (w.getName() == null || w.getName().isBlank()) continue;
            String normName = normalize(w.getName());
            if (normName.length() > bestLen && containsWordOrPhrase(normalizedText, normName)) {
                best = w;
                bestPhrase = normName;
                bestLen = normName.length();
            }
            if (normName.startsWith("vi ")) {
                String shortName = normName.substring(3).trim();
                if (!shortName.isEmpty() && shortName.length() > bestLen && containsWordOrPhrase(normalizedText, shortName)) {
                    best = w;
                    bestPhrase = shortName;
                    bestLen = shortName.length();
                }
            }
        }
        if (best != null) return new WalletMatch(best, bestPhrase);

        Map<String, List<String>> walletAliases = Map.of(
                "CASH", List.of("tien mat", "cash", "vi mat"),
                "BANK", List.of("ngan hang", "bank", "the", "vcb", "vietcombank", "techcombank", "tcb", "mb", "mbbank", "acb", "bidv", "tpbank", "vpbank"),
                "EWALLET", List.of("momo", "zalopay", "vnpay", "shopeepay", "vi dien tu"),
                "E_WALLET", List.of("momo", "zalopay", "vnpay", "shopeepay", "vi dien tu")
        );
        for (Wallet w : wallets) {
            String wType = w.getType() != null ? w.getType().trim().toUpperCase(Locale.ROOT) : "";
            List<String> aliases = walletAliases.getOrDefault(wType, List.of());
            for (String alias : aliases) {
                if (containsWordOrPhrase(normalizedText, alias)) {
                    return new WalletMatch(w, alias);
                }
            }
        }
        return null;
    }

    private record CategoryMatch(Category category, String reason) {}

    private CategoryMatch matchCategory(String normalizedText, String preferredType, boolean strictType, List<Category> categories, List<CategoryRule> rules) {
        if (normalizedText == null || normalizedText.isBlank()) return null;

        if (rules != null) {
            for (CategoryRule rule : rules) {
                if (rule.getKeyword() == null || rule.getCategory() == null) continue;
                if (strictType && preferredType != null && rule.getCategory().getType() != null
                        && !preferredType.equalsIgnoreCase(rule.getCategory().getType())) {
                    continue;
                }
                String normKw = normalize(rule.getKeyword());
                if (!normKw.isEmpty() && containsWordOrPhrase(normalizedText, normKw)) {
                    return new CategoryMatch(rule.getCategory(), "Quy tắc: \"" + rule.getKeyword() + "\"");
                }
            }
        }

        if (categories == null || categories.isEmpty()) return null;

        for (Category c : categories) {
            if (c.getName() == null) continue;
            if (strictType && preferredType != null && c.getType() != null && !preferredType.equalsIgnoreCase(c.getType())) {
                continue;
            }
            String normCat = normalize(c.getName());
            if (!normCat.isEmpty() && containsWordOrPhrase(normalizedText, normCat)) {
                return new CategoryMatch(c, "Khớp danh mục: " + c.getName());
            }
        }

        for (Map.Entry<String, List<String>> entry : BUILTIN_CATEGORY_HINTS.entrySet()) {
            for (String hint : entry.getValue()) {
                if (containsWordOrPhrase(normalizedText, hint)) {
                    Category found = findCategoryByNormalizedHint(categories, entry.getKey(), preferredType, strictType);
                    if (found != null) {
                        return new CategoryMatch(found, "Gợi ý tự động: \"" + hint + "\"");
                    }
                }
            }
        }

        for (Category c : categories) {
            if (preferredType != null && preferredType.equalsIgnoreCase(c.getType())) {
                return new CategoryMatch(c, "Mặc định theo loại");
            }
        }
        return null;
    }

    private Category findCategoryByNormalizedHint(List<Category> categories, String groupKey, String preferredType, boolean strictType) {
        for (Category c : categories) {
            if (c.getName() == null) continue;
            if (strictType && preferredType != null && c.getType() != null && !preferredType.equalsIgnoreCase(c.getType())) {
                continue;
            }
            String normName = normalize(c.getName());
            if (normName.contains(groupKey)) {
                return c;
            }
        }
        String firstToken = groupKey.split(" ")[0];
        for (Category c : categories) {
            if (c.getName() == null) continue;
            if (preferredType != null && c.getType() != null && !preferredType.equalsIgnoreCase(c.getType())) continue;
            if (normalize(c.getName()).contains(firstToken)) {
                return c;
            }
        }
        return null;
    }

    private static final Set<String> RAW_WALLET_CONNECTORS = Set.of(
            "ví", "vi", "tk", "từ", "tu", "bằng", "bang", "qua", "vào", "vao", "thẻ", "the"
    );
    private static final Set<String> RAW_TAI = Set.of("tài", "tai");
    private static final Set<String> RAW_KHOAN = Set.of("khoản", "khoan");

    private String buildCleanDescription(String rawText, int amountStart, int amountEnd, WalletMatch walletMatch, String datePhrase) {
        StringBuilder sb = new StringBuilder();
        if (amountStart > 0) sb.append(rawText, 0, amountStart);
        sb.append(" ");
        if (amountEnd >= 0 && amountEnd < rawText.length()) sb.append(rawText.substring(amountEnd));

        String cleaned = sb.toString().replaceAll("\\s+", " ").trim();
        if (cleaned.isEmpty()) return "";

        if (datePhrase != null && !datePhrase.isBlank()) {
            cleaned = stripPhrase(cleaned, datePhrase, false);
        }

        if (walletMatch != null && walletMatch.matchedPhrase() != null && !walletMatch.matchedPhrase().isBlank()) {
            cleaned = stripPhrase(cleaned, walletMatch.matchedPhrase(), true);
        }

        cleaned = cleaned.replaceAll("^[-,:;\\s]+|[-,:;\\s]+$", "").replaceAll("\\s+", " ").trim();
        if (!cleaned.isEmpty() && Character.isLowerCase(cleaned.charAt(0))) {
            cleaned = Character.toUpperCase(cleaned.charAt(0)) + cleaned.substring(1);
        }
        return cleaned;
    }

    private static String cleanRawWord(String token) {
        if (token == null) return "";
        return token.toLowerCase(Locale.ROOT).replaceAll("^[^\\p{L}\\p{N}]+|[^\\p{L}\\p{N}]+$", "");
    }

    private String stripPhrase(String input, String normalizedPhrase, boolean stripWalletPrefixes) {
        List<String> origTokens = new ArrayList<>(Arrays.asList(input.split("\\s+")));
        String[] phraseTokens = normalizedPhrase.trim().split("\\s+");

        boolean removedAny = true;
        while (removedAny && origTokens.size() >= phraseTokens.length) {
            removedAny = false;
            String[] normTokens = new String[origTokens.size()];
            for (int i = 0; i < origTokens.size(); i++) {
                normTokens[i] = normalize(origTokens.get(i));
            }

            for (int start = 0; start <= normTokens.length - phraseTokens.length; start++) {
                boolean match = true;
                for (int k = 0; k < phraseTokens.length; k++) {
                    if (!normTokens[start + k].equals(phraseTokens[k])) {
                        match = false;
                        break;
                    }
                }
                if (!match) continue;

                int stripStart = start;
                if (stripWalletPrefixes) {
                    while (stripStart > 0) {
                        String prevRaw = cleanRawWord(origTokens.get(stripStart - 1));
                        if (stripStart >= 2 && RAW_KHOAN.contains(prevRaw) && RAW_TAI.contains(cleanRawWord(origTokens.get(stripStart - 2)))) {
                            stripStart -= 2;
                        } else if (RAW_WALLET_CONNECTORS.contains(prevRaw)) {
                            stripStart -= 1;
                        } else {
                            break;
                        }
                    }
                }
                int stripEnd = start + phraseTokens.length;
                origTokens.subList(stripStart, stripEnd).clear();
                removedAny = true;
                break;
            }
        }
        return String.join(" ", origTokens);
    }

    public static String normalize(String input) {
        if (input == null) return "";
        String temp = Normalizer.normalize(input, Normalizer.Form.NFD);
        temp = temp.replaceAll("\\p{InCombiningDiacriticalMarks}+", "");
        temp = temp.replace('đ', 'd').replace('Đ', 'D');
        return temp.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9\\s]", " ").replaceAll("\\s+", " ").trim();
    }

    private boolean containsWordOrPhrase(String haystack, String needle) {
        if (haystack == null || needle == null || needle.isBlank()) return false;
        String paddedHaystack = " " + haystack + " ";
        String paddedNeedle = " " + needle + " ";
        return paddedHaystack.contains(paddedNeedle);
    }
}
