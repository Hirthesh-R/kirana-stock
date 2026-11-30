package com.enterprise.inventory.repository;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

import com.enterprise.inventory.model.SalesOrder;

public interface SalesOrderRepository extends JpaRepository<SalesOrder, Long> {

    List<SalesOrder> findAllByOrderByCreatedAtDescIdDesc();
}
