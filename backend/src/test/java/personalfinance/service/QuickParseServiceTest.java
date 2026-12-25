package personalfinance.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import personalfinance.entity.Category;
import personalfinance.entity.CategoryRule;
import personalfinance.entity.Wallet;
import personalfinance.repository.CategoryRepository;
import personalfinance.repository.CategoryRuleRepository;
import personalfinance.repository.WalletRepository;

import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

@ExtendWith(MockitoExtension.class)
class QuickParseServiceTest {

    @Mock private WalletRepository walletRepository;
    @Mock private CategoryRepository categoryRepository;
    @Mock private CategoryRuleRepository categoryRuleRepository;

    @InjectMocks private QuickParseService quickParseService;

    private List<Wallet> wallets;
    private List<Category> categories;
    private List<CategoryRule> rules;

    @BeforeEach
    void setUp() {
        wallets = List.of(
                Wallet.builder().id(1L).name("Tiền mặt").type("CASH").balance(1_000_000.0).build(),
                Wallet.builder().id(2L).name("Momo").type("EWALLET").balance(2_000_000.0).build(),
                Wallet.builder().id(3L).name("Vietcombank").type("BANK").balance(10_000_000.0).build()
        );
        Category food = Category.builder().id(10L).name("Ăn uống").type("EXPENSE").color("#f97316").build();
        Category transport = Category.builder().id(11L).name("Di chuyển").type("EXPENSE").color("#3b82f6").build();
        Category salary = Category.builder().id(12L).name("Lương").type("INCOME").color("#10b981").build();
        categories = List.of(food, transport, salary);

        rules = List.of(
                CategoryRule.builder().id(100L).keyword("Grab").category(transport).priority(10).build(),
                CategoryRule.builder().id(101L).keyword("Xăng").category(transport).priority(5).build()
        );
    }

    @Test
    void shouldParseExpenseWithKUnitAndWalletName() {
        QuickParseService.QuickParseResult res = quickParseService.parse("Ăn trưa 45k ví Momo", wallets, categories, rules);
        assertTrue(res.isValid());
        assertEquals("EXPENSE", res.getType());
        assertEquals(45_000.0, res.getAmount());
        assertEquals(2L, res.getWalletId());
        assertEquals(10L, res.getCategoryId());
        assertEquals("Ăn trưa", res.getDescription());
    }

    @Test
    void shouldParseIncomeWithMillionUnitAndBankAlias() {
        QuickParseService.QuickParseResult res = quickParseService.parse("Lương tháng 11 15.5tr VCB", wallets, categories, rules);
        assertTrue(res.isValid());
        assertEquals("INCOME", res.getType());
        assertEquals(15_500_000.0, res.getAmount());
        assertEquals(3L, res.getWalletId());
        assertEquals(12L, res.getCategoryId());
        assertEquals("Lương tháng 11", res.getDescription());
    }

    @Test
    void shouldPrioritizeUserKeywordRule() {
        QuickParseService.QuickParseResult res = quickParseService.parse("Đổ xăng xe 120.5k tiền mặt", wallets, categories, rules);
        assertTrue(res.isValid());
        assertEquals(120_500.0, res.getAmount());
        assertEquals(1L, res.getWalletId());
        assertEquals(11L, res.getCategoryId());
        assertEquals("Đổ xăng xe", res.getDescription());
        assertNotNull(res.getMatchedRule());
        assertTrue(res.getMatchedRule().contains("Xăng"));
    }

    @Test
    void shouldStripWalletPhraseWithPrefixesAndUnaccentedText() {
        List<Wallet> viWallets = List.of(
                Wallet.builder().id(1L).name("Ví Tiền Mặt").type("CASH").balance(1_000_000.0).build(),
                Wallet.builder().id(2L).name("Momo").type("EWALLET").balance(2_000_000.0).build(),
                Wallet.builder().id(3L).name("Vietcombank").type("BANK").balance(10_000_000.0).build()
        );

        QuickParseService.QuickParseResult r1 = quickParseService.parse("Mua cafe 35k bằng tien mat", viWallets, categories, rules);
        assertTrue(r1.isValid());
        assertEquals(1L, r1.getWalletId());
        assertEquals("Mua cafe", r1.getDescription());

        QuickParseService.QuickParseResult r2 = quickParseService.parse("Trà sữa 50k từ tài khoản VCB", viWallets, categories, rules);
        assertTrue(r2.isValid());
        assertEquals(3L, r2.getWalletId());
        assertEquals("Trà sữa", r2.getDescription());

        QuickParseService.QuickParseResult r3 = quickParseService.parse("45k ví Momo ăn sáng", viWallets, categories, rules);
        assertTrue(r3.isValid());
        assertEquals(2L, r3.getWalletId());
        assertEquals("Ăn sáng", r3.getDescription());
    }

    @Test
    void shouldDetectRelativeDatesAndCleanDescription() {
        QuickParseService.QuickParseResult res = quickParseService.parse("Hôm qua ăn phở 50k ví Momo", wallets, categories, rules);
        assertTrue(res.isValid());
        assertEquals(50_000.0, res.getAmount());
        assertEquals(2L, res.getWalletId());
        assertEquals("Momo", res.getWalletName());
        assertEquals("Hôm qua", res.getDateLabel());
        assertEquals(LocalDate.now().minusDays(1).toString(), res.getTransactionDate());
        assertEquals("Ăn phở", res.getDescription());
    }

    @Test
    void shouldRejectInputWithoutAmount() {
        QuickParseService.QuickParseResult res = quickParseService.parse("Đi cà phê với bạn", wallets, categories, rules);
        assertFalse(res.isValid());
        assertNotNull(res.getError());
    }

    @Test
    void shouldParseVietnameseShorthandDatesRefundsAndPreserveAccentedWords() {
        // 1tr5 & 35k5 & 1.500k shorthand
        QuickParseService.QuickParseResult r1 = quickParseService.parse("Mua giày 1tr5 Momo", wallets, categories, rules);
        assertTrue(r1.isValid());
        assertEquals(1_500_000.0, r1.getAmount());
        assertEquals(2L, r1.getWalletId());
        assertEquals("Mua giày", r1.getDescription());

        QuickParseService.QuickParseResult r2 = quickParseService.parse("Trà sữa 35k5 tiền mặt", wallets, categories, rules);
        assertTrue(r2.isValid());
        assertEquals(35_500.0, r2.getAmount());

        QuickParseService.QuickParseResult r3 = quickParseService.parse("Tiền thưởng 1.500k VCB", wallets, categories, rules);
        assertTrue(r3.isValid());
        assertEquals("INCOME", r3.getType());
        assertEquals(1_500_000.0, r3.getAmount());

        // Refund with Shopee keyword stays INCOME (never flipped to EXPENSE)
        QuickParseService.QuickParseResult r4 = quickParseService.parse("Hoàn tiền Shopee 150k ví Momo", wallets, categories, rules);
        assertTrue(r4.isValid());
        assertEquals("INCOME", r4.getType());
        assertEquals(150_000.0, r4.getAmount());

        // Accented words "tư" (Đầu tư) and "quà" (Mua quà) are NOT stripped as wallet prepositions "từ"/"qua"
        QuickParseService.QuickParseResult r5 = quickParseService.parse("Mua quà 200k Momo", wallets, categories, rules);
        assertTrue(r5.isValid());
        assertEquals("Mua quà", r5.getDescription());

        // Explicit dd/MM date does not hijack amount
        QuickParseService.QuickParseResult r6 = quickParseService.parse("Ăn lẩu 250000 ngày 12/12", wallets, categories, rules);
        assertTrue(r6.isValid());
        assertEquals(250_000.0, r6.getAmount());
        assertTrue(r6.getTransactionDate().endsWith("-12-12"));
    }
}
