package com.enterprise.inventory.repository;

import org.springframework.data.jpa.repository.JpaRepository;

import com.enterprise.inventory.model.Warehouse;

public interface WarehouseRepository extends JpaRepository<Warehouse, Long> {
}