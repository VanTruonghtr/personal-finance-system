package personalfinance.controller;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.ResponseEntity;
import personalfinance.entity.User;
import personalfinance.repository.*;
import personalfinance.security.CurrentUserService;
import personalfinance.service.CashflowProtectionService;
import personalfinance.service.GroqAiService;

import java.text.Normalizer;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class FinancialAdvisorGuardrailTest {

    @Mock private WalletRepository walletRepository;
    @Mock private TransactionRepository transactionRepository;
    @Mock private CategoryRepository categoryRepository;
    @Mock private SavingsGoalRepository goalRepository;
    @Mock private RecurringTransactionRepository recurringRepository;
    @Mock private CurrentUserService currentUserService;
    @Mock private GroqAiService groqAiService;
    @Mock private CashflowProtectionService cashflowProtectionService;

    @InjectMocks
    private FinancialAdvisorController controller;

    private String norm(String s) {
        String temp = Normalizer.normalize(s.toLowerCase(Locale.ROOT), Normalizer.Form.NFD);
        return temp.replaceAll("\\p{InCombiningDiacriticalMarks}+", "").replace('đ', 'd').trim();
    }

    @Test
    void shouldAllowPersonalFinanceAndGreetingQuestions() {
        assertTrue(controller.isWithinFinanceScope(norm("Tháng này mình chi ăn uống bao nhiêu?"), List.of()));
        assertTrue(controller.isWithinFinanceScope(norm("Có nên mua tai nghe 2tr không?"), List.of()));
        assertTrue(controller.isWithinFinanceScope(norm("Số dư ví Momo?"), List.of()));
        assertTrue(controller.isWithinFinanceScope(norm("Xin chào, bạn làm được gì?"), List.of()));
        assertTrue(controller.isWithinFinanceScope(norm("Chi tiết?"), List.of(Map.of("role", "user", "text", "Chi tiêu tháng 11"))));
    }

    @Test
    void shouldBlockOutOfScopeQuestionsWithoutCallingGroq() {
        User u = User.builder().id(1L).email("u@test.com").fullName("Tester").build();
        when(currentUserService.getCurrentUser()).thenReturn(u);

        for (String offTopic : List.of(
                "Viết code Python tìm số nguyên tố",
                "Thời tiết hôm nay ở TP.HCM thế nào?",
                "Hướng dẫn nấu phở bò ngon"
        )) {
            FinancialAdvisorController.AskRequest req = new FinancialAdvisorController.AskRequest();
            req.setQuestion(offTopic);

            ResponseEntity<?> res = controller.askAdvisor(req);
            assertEquals(200, res.getStatusCode().value());

            @SuppressWarnings("unchecked")
            Map<String, Object> body = assertInstanceOf(Map.class, res.getBody());
            assertEquals("guardrail", body.get("provider"));
            assertEquals("scope-filter", body.get("model"));
            assertEquals(FinancialAdvisorController.OFF_TOPIC_REFUSAL_MESSAGE, body.get("answer"));
        }

        verifyNoInteractions(groqAiService, transactionRepository, walletRepository);
    }
}
