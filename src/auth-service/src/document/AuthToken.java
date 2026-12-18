package com.ats.auth.document;

import com.fasterxml.jackson.annotation.JsonIgnore;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.Id;
import org.springframework.data.domain.Persistable;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.time.LocalDateTime;
import java.util.UUID;

@Document(collection = "auth_tokens")
@Getter
@Setter
@NoArgsConstructor
public class AuthToken implements Persistable<UUID> {

    public enum TokenType {
        EMAIL_VERIFICATION,
        PASSWORD_RESET,
        REFRESH
    }

    @Id
    private UUID id = UUID.randomUUID();

    private UUID userId;

    @Indexed(unique = true)
    private String tokenHash;

    private TokenType type;

    @Indexed(expireAfter = "0s")
    private Instant expiresAt;

    private boolean used = false;

    @CreatedDate
    private LocalDateTime createdAt;

    public AuthToken(UUID userId, String tokenHash, TokenType type, Instant expiresAt) {
        this.id = UUID.randomUUID();
        this.userId = userId;
        this.tokenHash = tokenHash;
        this.type = type;
        this.expiresAt = expiresAt;
        this.used = false;
    }

    @Override
    @JsonIgnore
    public boolean isNew() {
        return this.createdAt == null;
    }
}
