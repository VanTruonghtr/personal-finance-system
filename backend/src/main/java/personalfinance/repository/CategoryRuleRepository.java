package personalfinance.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import personalfinance.entity.Category;
import personalfinance.entity.CategoryRule;

import java.util.List;
import java.util.Optional;

public interface CategoryRuleRepository extends JpaRepository<CategoryRule, Long> {
    List<CategoryRule> findByUserIdOrderByPriorityDescIdDesc(Long userId);
    Optional<CategoryRule> findByIdAndUserId(Long id, Long userId);

    @Modifying
    @Query("UPDATE CategoryRule r SET r.category = :newCategory WHERE r.user.id = :userId AND r.category.id = :oldCategoryId")
    int reassignCategoryForUser(
        @Param("userId") Long userId,
        @Param("oldCategoryId") Long oldCategoryId,
        @Param("newCategory") Category newCategory
    );
}
