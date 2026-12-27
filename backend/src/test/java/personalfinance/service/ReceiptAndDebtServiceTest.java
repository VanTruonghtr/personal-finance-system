package personalfinance.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.ResponseEntity;
import personalfinance.controller.DebtController;
import personalfinance.entity.Category;
import personalfinance.entity.DebtRecord;
import personalfinance.entity.User;
import personalfinance.entity.Wallet;
import personalfinance.repository.CategoryRepository;
import personalfinance.repository.DebtRecordRepository;
import personalfinance.repository.WalletRepository;
import personalfinance.security.CurrentUserService;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ReceiptAndDebtServiceTest {

    @Mock
    private WalletRepository walletRepository;
    @Mock
    private CategoryRepository categoryRepository;
    @Mock
    private QuickParseService quickParseService;
    @Mock
    private GroqAiService groqAiService;

    @InjectMocks
    private ReceiptParseService receiptParseService;

    @Mock
    private DebtRecordRepository debtRecordRepository;
    @Mock
    private TransactionService transactionService;
    @Mock
    private CurrentUserService currentUserService;

    @InjectMocks
    private DebtController debtController;

    @Test
    void receiptParserShouldExtractSupermarketTotalAndIgnoreCashChange() {
        Wallet momo = Wallet.builder().id(3L).name("Ví MoMo").type("EWALLET").status("ACTIVE").balance(2_000_000.0).build();
        Category food = Category.builder().id(4L).name("Ăn uống").type("EXPENSE").build();

        when(walletRepository.findByUserId(1L)).thenReturn(List.of(momo));
        when(categoryRepository.findByUserIsNullOrUserId(1L)).thenReturn(List.of(food));
        when(groqAiService.isConfigured()).thenReturn(false);
        when(quickParseService.parseForUser(anyString(), eq(1L))).thenReturn(
                QuickParseService.QuickParseResult.builder().valid(true).categoryId(4L).categoryName("Ăn uống").build()
        );

        String ocr = """
                HIGHLANDS COFFEE
                Ngày: 25/12/2026 14:30
                1 Phin Sữa Đá L      55.000
                1 Bánh Mì Que        19.000
                Tổng thanh toán:     74.000 đ
                Tiền khách đưa:     100.000 đ
                Tiền thừa:           26.000 đ
                Ví MoMo
                """;

        ReceiptParseService.ReceiptParseResult res = receiptParseService.parseReceiptText(ocr, 1L);

        assertTrue(res.isValid());
        assertEquals("EXPENSE", res.getType());
        assertEquals(74_000.0, res.getAmount());
        assertEquals("2026-12-25", res.getTransactionDate());
        assertEquals("14:30", res.getTransactionTime());
        assertEquals(3L, res.getWalletId());
        assertEquals(4L, res.getCategoryId());
        assertTrue(res.getDescription().contains("Highlands"));
    }

    @Test
    void receiptParserShouldPreferExplicitMoMoOverCashAndGroqGuess() {
        Wallet cash = Wallet.builder().id(1L).name("Ví Tiền Mặt").type("CASH").status("ACTIVE").balance(4_000_000.0).build();
        Wallet vcb = Wallet.builder().id(2L).name("Vietcombank Cá Nhân").type("BANK").status("ACTIVE").balance(40_000_000.0).build();
        Wallet momo = Wallet.builder().id(3L).name("Ví MoMo").type("EWALLET").status("ACTIVE").balance(4_000_000.0).build();
        Category food = Category.builder().id(4L).name("Ăn uống").type("EXPENSE").build();

        when(walletRepository.findByUserId(1L)).thenReturn(List.of(cash, vcb, momo));
        when(categoryRepository.findByUserIsNullOrUserId(1L)).thenReturn(List.of(food));
        when(groqAiService.isConfigured()).thenReturn(true);
        when(quickParseService.parseForUser(anyString(), eq(1L))).thenReturn(
                QuickParseService.QuickParseResult.builder().valid(true).categoryId(4L).categoryName("Ăn uống").build()
        );
        // Simulate Groq mistakenly picking walletId=1 (Cash)
        when(groqAiService.chat(anyString(), anyList(), anyString())).thenReturn(
                GroqAiService.AiReply.builder()
                        .fromGroq(true)
                        .answer("{\"type\":\"EXPENSE\",\"amount\":187000,\"description\":\"Mua sắm Bách Hóa Xanh\",\"merchant\":\"Bách Hóa Xanh\",\"transactionDate\":\"2026-12-26\",\"categoryId\":4,\"walletId\":1}")
                        .build()
        );

        String ocr = """
                BÁCH HÓA XANH
                Ngày: 26/12/2026 18:14
                TỔNG CỘNG: 187.000 đ
                Thanh toán: MoMo
                """;

        ReceiptParseService.ReceiptParseResult res = receiptParseService.parseReceiptText(ocr, 1L);
        assertTrue(res.isValid());
        assertEquals(3L, res.getWalletId());
        assertEquals("Ví MoMo", res.getWalletName());
        assertEquals("18:14", res.getTransactionTime());
    }

    @Test
    void receiptParserShouldMatchSourceBankIgnoringBeneficiary() {
        Wallet cash = Wallet.builder().id(1L).name("Ví Tiền Mặt").type("CASH").status("ACTIVE").balance(4_000_000.0).build();
        Wallet vcb = Wallet.builder().id(2L).name("Vietcombank Cá Nhân").type("BANK").status("ACTIVE").balance(40_000_000.0).build();
        Wallet mb = Wallet.builder().id(5L).name("MB Bank").type("BANK").status("ACTIVE").balance(1_000_000.0).build();
        Category food = Category.builder().id(4L).name("Ăn uống").type("EXPENSE").build();

        when(walletRepository.findByUserId(1L)).thenReturn(List.of(cash, vcb, mb));
        when(categoryRepository.findByUserIsNullOrUserId(1L)).thenReturn(List.of(food));
        when(groqAiService.isConfigured()).thenReturn(false);
        when(quickParseService.parseForUser(anyString(), eq(1L))).thenReturn(
                QuickParseService.QuickParseResult.builder().valid(true).categoryId(4L).categoryName("Ăn uống").build()
        );

        String ocr = """
                Vietcombank
                Giao dịch thành công
                -250.000 VND
                26/12/2026 21:30
                Tài khoản nguồn: Vietcombank
                Ngân hàng nhận: MB Bank
                Nội dung: Chia tiền ăn lẩu nhóm bạn
                """;

        ReceiptParseService.ReceiptParseResult res = receiptParseService.parseReceiptText(ocr, 1L);
        assertTrue(res.isValid());
        assertEquals(2L, res.getWalletId());
        assertEquals(250_000.0, res.getAmount());
        assertEquals("21:30", res.getTransactionTime());
    }

    @Test
    void receiptParserShouldHandleRealThermalOcrTyposForBhxAndMoMo() {
        Wallet cash = Wallet.builder().id(1L).name("Ví Tiền Mặt").type("CASH").status("ACTIVE").balance(4_000_000.0).build();
        Wallet momo = Wallet.builder().id(3L).name("Ví MoMo").type("EWALLET").status("ACTIVE").balance(4_000_000.0).build();
        Category food = Category.builder().id(4L).name("Ăn uống").type("EXPENSE").build();

        when(walletRepository.findByUserId(1L)).thenReturn(List.of(cash, momo));
        when(categoryRepository.findByUserIsNullOrUserId(1L)).thenReturn(List.of(food));
        when(groqAiService.isConfigured()).thenReturn(false);
        when(quickParseService.parseForUser(anyString(), eq(1L))).thenReturn(
                QuickParseService.QuickParseResult.builder().valid(true).categoryId(4L).categoryName("Ăn uống").build()
        );

        String ocr = """
                BACH Hoa YAN
                Số HĐ: BHX-261226-0418
                Wgày: 26/12/2026 18:14
                = TONG CONG: 187.000 đ
                Thanh toán: WoWo
                """;

        ReceiptParseService.ReceiptParseResult res = receiptParseService.parseReceiptText(ocr, 1L);
        assertTrue(res.isValid());
        assertEquals(187_000.0, res.getAmount());
        assertEquals("2026-12-26", res.getTransactionDate());
        assertEquals("18:14", res.getTransactionTime());
        assertEquals(3L, res.getWalletId());
        assertEquals("Ví MoMo", res.getWalletName());
        assertTrue(res.getDescription().contains("Bách Hóa Xanh"));
    }

    @Test
    void splitBillShouldDivideEquallyAndSettlePartialThenFull() {
        User owner = User.builder().id(1L).email("u@test.com").build();
        when(currentUserService.getCurrentUser()).thenReturn(owner);
        when(debtRecordRepository.save(any(DebtRecord.class))).thenAnswer(inv -> {
            DebtRecord r = inv.getArgument(0);
            if (r.getId() == null) r.setId(50L);
            return r;
        });

        DebtController.SplitBillRequest splitReq = new DebtController.SplitBillRequest();
        splitReq.setTitle("Lẩu Haidilao cuối tuần");
        splitReq.setTotalBillAmount(1_200_000.0);
        splitReq.setParticipants(List.of("Minh Anh", "Quốc Bảo", "Thảo Vy"));
        splitReq.setIncludeSelf(true);

        ResponseEntity<?> splitRes = debtController.createSplitBill(splitReq);
        assertEquals(200, splitRes.getStatusCode().value());
        @SuppressWarnings("unchecked")
        Map<String, Object> body = assertInstanceOf(Map.class, splitRes.getBody());
        assertEquals(3, body.get("createdCount"));
        assertEquals(4, body.get("divisor"));
        assertEquals(300_000.0, body.get("sharePerPerson"));

        // Settle partial 100k -> OPEN, then remaining 200k -> SETTLED
        DebtRecord openDebt = DebtRecord.builder()
                .id(50L)
                .type("LEND")
                .counterparty("Minh Anh")
                .title("[Chia tiền] Lẩu Haidilao cuối tuần")
                .totalAmount(300_000.0)
                .paidAmount(0.0)
                .status("OPEN")
                .user(owner)
                .build();

        when(currentUserService.getCurrentUserId()).thenReturn(1L);
        when(debtRecordRepository.findByIdAndUserId(50L, 1L)).thenReturn(Optional.of(openDebt));
        when(categoryRepository.findByUserIsNullOrUserId(1L)).thenReturn(List.of(
                Category.builder().id(3L).name("Thu nhập khác").type("INCOME").build()
        ));

        DebtController.SettleDebtRequest partial = new DebtController.SettleDebtRequest();
        partial.setAmount(100_000.0);
        partial.setWalletId(2L);
        ResponseEntity<?> r1 = debtController.settleDebt(50L, partial);
        assertEquals(200, r1.getStatusCode().value());
        assertEquals(100_000.0, openDebt.getPaidAmount());
        assertEquals("OPEN", openDebt.getStatus());
        verify(transactionService).createTransaction(eq(2L), isNull(), eq(3L), eq("INCOME"), eq(100_000.0), contains("Minh Anh"), any(), eq(1L));

        ResponseEntity<?> r2 = debtController.settleDebt(50L, new DebtController.SettleDebtRequest());
        assertEquals(200, r2.getStatusCode().value());
        assertEquals(300_000.0, openDebt.getPaidAmount());
        assertEquals("SETTLED", openDebt.getStatus());
    }
}
