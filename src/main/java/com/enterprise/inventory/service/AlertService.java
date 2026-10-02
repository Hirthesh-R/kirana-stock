package com.enterprise.inventory.service;

import java.util.List;

import org.springframework.stereotype.Service;

import com.enterprise.inventory.dto.LowStockAlertDto;
import com.enterprise.inventory.repository.InventoryStockRepository;

@Service
public class AlertService {

    private final InventoryStockRepository stockRepository;

    public AlertService(InventoryStockRepository stockRepository) {
        this.stockRepository = stockRepository;
    }

    public List<LowStockAlertDto> getLowStockAlerts() {
        return stockRepository.findLowStock().stream()
                .map(s -> new LowStockAlertDto(
                        s.getProduct().getId(),
                        s.getProduct().getSku(),
                        s.getProduct().getName(),
                        s.getWarehouse().getId(),
                        s.getWarehouse().getCode(),
                        s.getQuantityAvailable(),
                        s.getProduct().getReorderThreshold()))
                .toList();
    }
}