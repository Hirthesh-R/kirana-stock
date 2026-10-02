package com.enterprise.inventory.repository;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

import com.enterprise.inventory.model.StockLedger;

public interface StockLedgerRepository extends JpaRepository<StockLedger, Long> {

    List<StockLedger> findAllByOrderByCreatedAtDesc();
}