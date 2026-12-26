package personalfinance.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import personalfinance.entity.DebtRecord;

import java.util.List;
import java.util.Optional;

public interface DebtRecordRepository extends JpaRepository<DebtRecord, Long> {
    List<DebtRecord> findByUserIdOrderByCreatedAtDescIdDesc(Long userId);
    Optional<DebtRecord> findByIdAndUserId(Long id, Long userId);
    void deleteByUserId(Long userId);
}
