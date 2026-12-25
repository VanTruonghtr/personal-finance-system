package personalfinance;

import jakarta.annotation.PostConstruct;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

import java.time.ZoneId;
import java.util.TimeZone;

@SpringBootApplication(scanBasePackages = "personalfinance")
public class PersonalFinanceBackendApplication {

    public static final ZoneId VN_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    public static void main(String[] args) {
        TimeZone.setDefault(TimeZone.getTimeZone(VN_ZONE));
        SpringApplication.run(PersonalFinanceBackendApplication.class, args);
    }

    @PostConstruct
    public void initTimeZone() {
        TimeZone.setDefault(TimeZone.getTimeZone(VN_ZONE));
    }
}
