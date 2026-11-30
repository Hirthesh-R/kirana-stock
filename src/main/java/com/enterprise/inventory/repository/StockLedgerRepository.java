package com.enterprise.inventory.repository;

import java.time.LocalDateTime;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.enterprise.inventory.model.StockLedger;

public interface StockLedgerRepository extends JpaRepository<StockLedger, Long> {

    List<StockLedger> findAllByOrderByCreatedAtDesc();

    long countByMovementType(String movementType);

    /** Units sold per hub and product since the given time, added up in the database. */
    @Query("SELECT l.sourceWarehouse.id AS warehouseId, l.product.id AS productId, SUM(l.quantity) AS units "
            + "FROM StockLedger l "
            + "WHERE l.movementType = 'SALE' AND l.createdAt >= :since "
            + "GROUP BY l.sourceWarehouse.id, l.product.id")
    List<SalesTotal> sumSalesSince(@Param("since") LocalDateTime since);

    interface SalesTotal {
        Long getWarehouseId();

        Long getProductId();

        Long getUnits();
    }
}
