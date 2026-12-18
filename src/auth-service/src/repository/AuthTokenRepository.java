package com.ats.auth.repository;

import com.ats.auth.document.AuthToken;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.UUID;

public interface AuthTokenRepository extends MongoRepository<AuthToken, UUID> {
    AuthToken findByTokenHashAndType(String tokenHash, AuthToken.TokenType type);
    void deleteByUserIdAndType(UUID userId, AuthToken.TokenType type);
    void deleteByUserId(UUID userId);
}
