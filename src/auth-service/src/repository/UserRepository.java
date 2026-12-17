package com.ats.auth.repository;

import com.ats.auth.document.User;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.time.LocalDateTime;
import java.util.UUID;

// Spring Data MongoDB automatically generates queries from these method names
public interface UserRepository extends MongoRepository<User, UUID> {
    User findByEmail(String email);
    boolean existsByEmail(String email);
    long countByActive(boolean active);
    long countByEmailVerified(boolean emailVerified);
    long countByRole(String role);
    long countByRoleAndActive(String role, boolean active);
    long countByLastLoginAtGreaterThanEqual(LocalDateTime since);
    long countByLastLoginAtIsNull();
    long countByCreatedAtGreaterThanEqual(LocalDateTime since);
}

