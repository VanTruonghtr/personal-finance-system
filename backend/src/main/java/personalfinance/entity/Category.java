package personalfinance.entity;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

@Entity
@Table(name = "categories")
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Category {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 255)
    private String name;

    @Column(nullable = false, length = 50)
    private String type; // INCOME / EXPENSE

    @Builder.Default
    @Column(length = 100)
    private String icon = "tag";

    @Builder.Default
    @Column(length = 50)
    private String color = "#6366f1";

    @Column(name = "budget_limit")
    @Builder.Default
    private Double budgetLimit = 0.0;

    @Column(name = "overridden_default_id")
    private Long overriddenDefaultId;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id")
    @JsonIgnore
    private User user;

    public static List<Category> resolveEffectiveForUser(List<Category> raw) {
        if (raw == null || raw.isEmpty()) return List.of();
        Set<String> overriddenKeys = new HashSet<>();
        Set<Long> overriddenDefaultIds = new HashSet<>();
        List<Category> userOwned = new ArrayList<>();
        for (Category c : raw) {
            if (c.getUser() != null) {
                overriddenKeys.add(effectiveKey(c));
                if (c.getOverriddenDefaultId() != null) {
                    overriddenDefaultIds.add(c.getOverriddenDefaultId());
                }
                userOwned.add(c);
            }
        }
        List<Category> result = new ArrayList<>(raw.size());
        for (Category c : raw) {
            if (c.getUser() == null
                    && !overriddenKeys.contains(effectiveKey(c))
                    && (c.getId() == null || !overriddenDefaultIds.contains(c.getId()))) {
                result.add(c);
            }
        }
        result.addAll(userOwned);
        return result;
    }

    public static String effectiveKey(Category c) {
        String type = c.getType() != null ? c.getType().trim().toUpperCase(Locale.ROOT) : "";
        String name = c.getName() != null ? c.getName().trim().toLowerCase(Locale.ROOT) : "";
        return type + "|" + name;
    }
}
