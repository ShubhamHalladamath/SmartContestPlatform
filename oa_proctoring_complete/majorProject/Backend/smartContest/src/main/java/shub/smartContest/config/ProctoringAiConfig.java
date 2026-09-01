package shub.smartContest.config;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.reactive.function.client.WebClient;

@Configuration
public class ProctoringAiConfig {

    @Value("${proctoring.ai.base-url:http://localhost:8000}")
    private String baseUrl;

    @Bean
    @Qualifier("proctoringAiWebClient")
    public WebClient proctoringAiWebClient() {
        return WebClient.builder()
                .baseUrl(baseUrl)
                .codecs(configurer -> configurer.defaultCodecs().maxInMemorySize(10 * 1024 * 1024))
                .build();
    }
}
