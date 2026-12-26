package personalfinance.controller;

import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import personalfinance.PersonalFinanceBackendApplication;
import personalfinance.entity.Transaction;
import personalfinance.security.CurrentUserService;
import personalfinance.service.GroqAiService;
import personalfinance.service.QuickParseService;
import personalfinance.service.ReceiptParseService;
import personalfinance.service.StatementImportService;
import personalfinance.service.TransactionService;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/transactions")
@RequiredArgsConstructor
public class TransactionController {

    private final TransactionService transactionService;
    private final QuickParseService quickParseService;
    private final ReceiptParseService receiptParseService;
    private final GroqAiService groqAiService;
    private final StatementImportService statementImportService;
    private final CurrentUserService currentUserService;

    @GetMapping
    public ResponseEntity<List<Transaction>> getAllTransactions() {
        Long userId = currentUserService.getCurrentUserId();
        return ResponseEntity.ok(transactionService.getTransactionsByUser(userId));
    }

    @Data
    public static class TxRequest {
        private Long walletId;
        private Long targetWalletId;
        private Long categoryId;
        private String type;
        private Double amount;
        private String description;
        private String transactionDate;
    }

    @Data
    public static class QuickParseRequest {
        private String text;
        private Long walletId;
        private Long categoryId;
    }

    @Data
    public static class ReceiptParseRequest {
        private String ocrText;
    }

    @Data
    public static class ImportBatchRequest {
        private Long defaultWalletId;
        private Boolean skipDuplicates;
        private List<StatementImportService.ImportRowRequest> rows;
    }

    @PostMapping
    public ResponseEntity<?> createTransaction(@RequestBody TxRequest req) {
        Long userId = currentUserService.getCurrentUserId();
        return ResponseEntity.ok(transactionService.createTransaction(
                req.getWalletId(), req.getTargetWalletId(), req.getCategoryId(),
                req.getType(), req.getAmount(), req.getDescription(),
                parseOptionalDateTime(req.getTransactionDate()), userId));
    }

    @PostMapping("/quick-parse/preview")
    public ResponseEntity<QuickParseService.QuickParseResult> previewQuickParse(@RequestBody QuickParseRequest req) {
        Long userId = currentUserService.getCurrentUserId();
        return ResponseEntity.ok(quickParseService.parseForUser(req.getText(), userId));
    }

    @PostMapping("/receipt-parse")
    public ResponseEntity<ReceiptParseService.ReceiptParseResult> parseReceipt(@RequestBody ReceiptParseRequest req) {
        Long userId = currentUserService.getCurrentUserId();
        return ResponseEntity.ok(receiptParseService.parseReceiptText(req != null ? req.getOcrText() : null, userId));
    }

    @PostMapping("/voice-transcribe")
    public ResponseEntity<?> transcribeVoice(@RequestParam("file") MultipartFile file) {
        if (file == null || file.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không nhận được dữ liệu ghi âm"));
        }
        if (file.getSize() > 10 * 1024 * 1024) {
            return ResponseEntity.badRequest().body(Map.of("message", "Đoạn ghi âm quá lớn (tối đa 10MB)"));
        }
        try {
            Long userId = currentUserService.getCurrentUserId();
            GroqAiService.AiReply reply = groqAiService.transcribeAudio(file.getBytes(), file.getOriginalFilename());
            if (!reply.isFromGroq() || reply.getAnswer() == null) {
                return ResponseEntity.badRequest().body(Map.of(
                        "message", reply.getErrorReason() != null ? reply.getErrorReason() : "Không nhận diện được giọng nói"
                ));
            }
            QuickParseService.QuickParseResult parsed = quickParseService.parseForUser(reply.getAnswer(), userId);
            return ResponseEntity.ok(Map.of(
                    "transcript", reply.getAnswer(),
                    "parsed", parsed
            ));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không thể xử lý tệp âm thanh"));
        }
    }

    @PostMapping("/quick-parse")
    public ResponseEntity<?> createQuickParsedTransaction(@RequestBody QuickParseRequest req) {
        Long userId = currentUserService.getCurrentUserId();
        QuickParseService.QuickParseResult parsed = quickParseService.parseForUser(req.getText(), userId);
        if (!parsed.isValid()) {
            return ResponseEntity.badRequest().body(Map.of("message", parsed.getError()));
        }
        Long walletId = req.getWalletId() != null ? req.getWalletId() : parsed.getWalletId();
        if (walletId == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Bạn cần tạo ít nhất 1 ví đang hoạt động trước khi ghi giao dịch nhanh"));
        }
        Long categoryId = req.getCategoryId() != null ? req.getCategoryId() : parsed.getCategoryId();
        LocalDateTime txDate = (parsed.getDateLabel() != null && parsed.getTransactionDate() != null)
                ? LocalDate.parse(parsed.getTransactionDate()).atTime(12, 0)
                : LocalDateTime.now(PersonalFinanceBackendApplication.VN_ZONE);
        Transaction created = transactionService.createTransaction(
                walletId,
                null,
                categoryId,
                parsed.getType(),
                parsed.getAmount(),
                parsed.getDescription(),
                txDate,
                userId
        );
        return ResponseEntity.ok(Map.of(
                "transaction", created,
                "parsed", parsed
        ));
    }

    @PostMapping("/import/preview")
    public ResponseEntity<StatementImportService.ImportPreviewResponse> previewImport(@RequestBody ImportBatchRequest req) {
        Long userId = currentUserService.getCurrentUserId();
        return ResponseEntity.ok(statementImportService.preview(req.getRows(), req.getDefaultWalletId(), userId));
    }

    @PostMapping("/import/commit")
    public ResponseEntity<?> commitImport(@RequestBody ImportBatchRequest req) {
        Long userId = currentUserService.getCurrentUserId();
        boolean skipDup = req.getSkipDuplicates() == null || req.getSkipDuplicates();
        if (req.getDefaultWalletId() == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Vui lòng chọn ví đích để nhập sao kê"));
        }
        return ResponseEntity.ok(statementImportService.commit(req.getRows(), req.getDefaultWalletId(), skipDup, userId));
    }

    @PutMapping("/{id}")
    public ResponseEntity<?> updateTransaction(@PathVariable Long id, @RequestBody TxRequest req) {
        Long userId = currentUserService.getCurrentUserId();
        return ResponseEntity.ok(transactionService.updateTransaction(
                id, req.getWalletId(), req.getTargetWalletId(), req.getCategoryId(),
                req.getType(), req.getAmount(), req.getDescription(),
                parseOptionalDateTime(req.getTransactionDate()), userId));
    }

    static LocalDateTime parseOptionalDateTime(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String trimmed = raw.trim();
        if (trimmed.length() == 10) {
            try {
                return LocalDate.parse(trimmed).atStartOfDay();
            } catch (Exception e) {
                throw new IllegalArgumentException("Định dạng ngày giao dịch không hợp lệ (cần yyyy-MM-dd)");
            }
        }
        try {
            return LocalDateTime.parse(trimmed);
        } catch (Exception ignored) {
        }
        try {
            return OffsetDateTime.parse(trimmed)
                    .atZoneSameInstant(PersonalFinanceBackendApplication.VN_ZONE)
                    .toLocalDateTime();
        } catch (Exception ignored) {
        }
        try {
            return Instant.parse(trimmed)
                    .atZone(PersonalFinanceBackendApplication.VN_ZONE)
                    .toLocalDateTime();
        } catch (Exception ignored) {
        }
        throw new IllegalArgumentException("Định dạng ngày giờ giao dịch không hợp lệ");
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<?> deleteTransaction(@PathVariable Long id) {
        Long userId = currentUserService.getCurrentUserId();
        transactionService.deleteTransaction(id, userId);
        return ResponseEntity.ok().build();
    }
}
