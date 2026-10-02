package com.enterprise.inventory.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import com.enterprise.inventory.model.InventoryStock;

public interface InventoryStockRepository extends JpaRepository<InventoryStock, Long> {

    Optional<InventoryStock> findByWarehouseIdAndProductId(Long warehouseId, Long productId);

    @Query("SELECT s FROM InventoryStock s WHERE s.quantityAvailable <= s.product.reorderThreshold")
    List<InventoryStock> findLowStock();
}