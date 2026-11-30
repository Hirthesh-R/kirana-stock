package com.enterprise.inventory.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.enterprise.inventory.model.InventoryStock;

import jakarta.persistence.LockModeType;

public interface InventoryStockRepository extends JpaRepository<InventoryStock, Long> {

    Optional<InventoryStock> findByWarehouseIdAndProductId(Long warehouseId, Long productId);

    /**
     * Loads a stock row with a database write lock (SELECT ... FOR UPDATE), so two orders
     * placed at the same moment cannot both sell the last units.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT s FROM InventoryStock s WHERE s.warehouse.id = :warehouseId AND s.product.id = :productId")
    Optional<InventoryStock> findForUpdate(@Param("warehouseId") Long warehouseId,
                                           @Param("productId") Long productId);

    @Query("SELECT s FROM InventoryStock s WHERE s.quantityAvailable <= s.product.reorderThreshold")
    List<InventoryStock> findLowStock();
}
