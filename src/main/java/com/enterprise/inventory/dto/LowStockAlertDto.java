package com.enterprise.inventory.dto;

public record LowStockAlertDto(
        Long productId,
        String sku,
        String productName,
        Long warehouseId,
        String warehouseCode,
        Integer quantityAvailable,
        Integer reorderThreshold) {
}