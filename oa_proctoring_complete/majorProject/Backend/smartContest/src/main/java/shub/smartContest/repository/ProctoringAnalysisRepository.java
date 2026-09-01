package shub.smartContest.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import shub.smartContest.entity.ProctoringAnalysis;
import java.util.List;
import java.util.Optional;

public interface ProctoringAnalysisRepository extends JpaRepository<ProctoringAnalysis, Long> {
    List<ProctoringAnalysis> findBySessionId(Long sessionId);
    Optional<ProctoringAnalysis> findByImageId(Long imageId);
}
