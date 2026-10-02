package com.enterprise.inventory.repository;

import org.springframework.data.jpa.repository.JpaRepository;

import com.enterprise.inventory.model.Product;

public interface ProductRepository extends JpaRepository<Product, Long> {
}