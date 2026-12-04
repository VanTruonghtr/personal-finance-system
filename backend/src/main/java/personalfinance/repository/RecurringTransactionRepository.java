package personalfinance.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import personalfinance.entity.Category;
import personalfinance.entity.RecurringTransaction;
import java.util.List;

public interface RecurringTransactionRepository extends JpaRepository<RecurringTransaction, Long> {
    List<RecurringTransaction> findByUserId(Long userId);

    @Modifying
    @Query("UPDATE RecurringTransaction r SET r.category = :newCategory WHERE r.user.id = :userId AND r.category.id = :oldCategoryId")
    int reassignCategoryForUser(
        @Param("userId") Long userId,
        @Param("oldCategoryId") Long oldCategoryId,
        @Param("newCategory") Category newCategory
    );
}