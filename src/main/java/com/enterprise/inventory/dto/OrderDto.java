package com.enterprise.inventory.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

import com.enterprise.inventory.model.OrderItem;
import com.enterprise.inventory.model.SalesOrder;

/** API view of a sales order (keeps JPA entities out of the JSON). */
public record OrderDto(
        Long id,
        String orderNumber,
        String shopName,
        Long warehouseId,
        String warehouseCode,
        String source,
        String status,
        BigDecimal totalAmount,
        LocalDateTime createdAt,
        List<Item> items) {

    public record Item(Long productId, String sku, String name, int quantity,
                       BigDecimal unitPrice, BigDecimal lineTotal) {

        static Item from(OrderItem item) {
            return new Item(item.getProduct().getId(), item.getProduct().getSku(), item.getProduct().getName(),
                    item.getQuantity(), item.getUnitPrice(), item.getLineTotal());
        }
    }

    public static OrderDto from(SalesOrder order) {
        return new OrderDto(order.getId(), order.getOrderNumber(), order.getShopName(),
                order.getWarehouse().getId(), order.getWarehouse().getCode(), order.getSource(),
                order.getStatus(), order.getTotalAmount(), order.getCreatedAt(),
                order.getItems().stream().map(Item::from).toList());
    }
}
