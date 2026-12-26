package personalfinance.controller;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.ResponseEntity;
import personalfinance.entity.Category;
import personalfinance.entity.User;
import personalfinance.repository.CategoryRepository;
import personalfinance.repository.CategoryRuleRepository;
import personalfinance.repository.RecurringTransactionRepository;
import personalfinance.repository.TransactionRepository;
import personalfinance.security.CurrentUserService;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class CategoryIsolationTest {

    @Mock
    private CategoryRepository categoryRepository;
    @Mock
    private TransactionRepository transactionRepository;
    @Mock
    private CategoryRuleRepository categoryRuleRepository;
    @Mock
    private RecurringTransactionRepository recurringTransactionRepository;
    @Mock
    private CurrentUserService currentUserService;

    @InjectMocks
    private CategoryController categoryController;

    @Test
    void resolveEffectiveForUserShouldOverrideDefaultCategoryWithUserCopy() {
        User owner = User.builder().id(10L).email("u1@test.com").build();
        Category sharedFood = Category.builder().id(1L).name("Ăn uống").type("EXPENSE").budgetLimit(0.0).user(null).build();
        Category sharedMove = Category.builder().id(2L).name("Di chuyển").type("EXPENSE").budgetLimit(0.0).user(null).build();
        Category userFood = Category.builder().id(99L).name("Ăn uống").type("EXPENSE").budgetLimit(3_000_000.0).user(owner).build();

        List<Category> resolved = Category.resolveEffectiveForUser(List.of(sharedFood, sharedMove, userFood));

        assertEquals(2, resolved.size());
        assertTrue(resolved.stream().anyMatch(c -> c.getId().equals(2L)));
        assertTrue(resolved.stream().anyMatch(c -> c.getId().equals(99L) && c.getBudgetLimit() == 3_000_000.0));
        assertFalse(resolved.stream().anyMatch(c -> c.getId().equals(1L)));
    }

    @Test
    void updateDefaultCategoryShouldCreateUserCopyWithoutMutatingSharedRow() {
        User owner = User.builder().id(10L).email("u1@test.com").build();
        Category shared = Category.builder()
                .id(4L)
                .name("Ăn uống")
                .type("EXPENSE")
                .icon("utensils")
                .color("#F59E0B")
                .budgetLimit(0.0)
                .user(null)
                .build();

        when(currentUserService.getCurrentUser()).thenReturn(owner);
        when(categoryRepository.findById(4L)).thenReturn(Optional.of(shared));
        when(categoryRepository.findByUserIsNullOrUserId(10L)).thenReturn(List.of(shared));
        when(categoryRepository.save(any(Category.class))).thenAnswer(inv -> {
            Category c = inv.getArgument(0);
            if (c.getId() == null) c.setId(101L);
            return c;
        });

        CategoryController.CategoryRequest req = new CategoryController.CategoryRequest();
        req.setBudgetLimit(5_000_000.0);
        req.setIcon("coffee");

        ResponseEntity<?> response = categoryController.updateCategory(4L, req);

        assertEquals(200, response.getStatusCode().value());
        Category saved = assertInstanceOf(Category.class, response.getBody());
        assertEquals(101L, saved.getId());
        assertEquals(10L, saved.getUser().getId());
        assertEquals(5_000_000.0, saved.getBudgetLimit());
        assertEquals("coffee", saved.getIcon());
        assertEquals("utensils", shared.getIcon());
        assertEquals(0.0, shared.getBudgetLimit());

        verify(transactionRepository).reassignCategoryForUser(10L, 4L, saved);
        verify(categoryRuleRepository).reassignCategoryForUser(10L, 4L, saved);
        verify(recurringTransactionRepository).reassignCategoryForUser(10L, 4L, saved);
        assertEquals(4L, saved.getOverriddenDefaultId());

        // Even if the user renames their personal copy, overriddenDefaultId still masks shared default #4
        saved.setName("Ăn uống & Cafe");
        List<Category> afterRename = Category.resolveEffectiveForUser(List.of(shared, saved));
        assertEquals(1, afterRename.size());
        assertEquals("Ăn uống & Cafe", afterRename.get(0).getName());
    }
}
