package personalfinance.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import personalfinance.entity.ProtectionCommitment;

import java.util.List;
import java.util.Optional;

public interface ProtectionCommitmentRepository extends JpaRepository<ProtectionCommitment, Long> {
    List<ProtectionCommitment> findByUserIdOrderByCreatedAtDescIdDesc(Long userId);
    List<ProtectionCommitment> findByUserIdAndTargetMonthOrderByCreatedAtDescIdDesc(Long userId, String targetMonth);
    Optional<ProtectionCommitment> findByIdAndUserId(Long id, Long userId);
}
