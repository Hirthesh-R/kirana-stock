package com.enterprise.inventory.service;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.enterprise.inventory.dto.CreateOrderRequest;
import com.enterprise.inventory.dto.OrderDto;
import com.enterprise.inventory.model.InventoryStock;
import com.enterprise.inventory.model.OrderItem;
import com.enterprise.inventory.model.Product;
import com.enterprise.inventory.model.SalesOrder;
import com.enterprise.inventory.model.StockLedger;
import com.enterprise.inventory.model.Warehouse;
import com.enterprise.inventory.repository.InventoryStockRepository;
import com.enterprise.inventory.repository.ProductRepository;
import com.enterprise.inventory.repository.SalesOrderRepository;
import com.enterprise.inventory.repository.StockLedgerRepository;
import com.enterprise.inventory.repository.WarehouseRepository;

/**
 * Places shop orders: checks stock for every line, deducts it and writes a SALE entry
 * to the ledger, all in one transaction. If any line is short, nothing changes.
 */
@Service
public class OrderService {

    public static final String SOURCE_MANUAL = "MANUAL";
    public static final String SOURCE_AI_CHAT = "AI_CHAT";

    private final SalesOrderRepository orderRepository;
    private final InventoryStockRepository stockRepository;
    private final ProductRepository productRepository;
    private final WarehouseRepository warehouseRepository;
    private final StockLedgerRepository ledgerRepository;

    public OrderService(SalesOrderRepository orderRepository,
                        InventoryStockRepository stockRepository,
                        ProductRepository productRepository,
                        WarehouseRepository warehouseRepository,
                        StockLedgerRepository ledgerRepository) {
        this.orderRepository = orderRepository;
        this.stockRepository = stockRepository;
        this.productRepository = productRepository;
        this.warehouseRepository = warehouseRepository;
        this.ledgerRepository = ledgerRepository;
    }

    @Transactional
    public OrderDto placeOrder(CreateOrderRequest request) {
        Warehouse warehouse = warehouseRepository.findById(request.warehouseId())
                .orElseThrow(() -> new IllegalArgumentException("Warehouse not found: " + request.warehouseId()));

        // Merge repeated products into one line. A sorted map also means stock rows are always
        // locked in the same order (by product id), which avoids deadlocks between orders.
        Map<Long, Integer> quantities = new TreeMap<>();
        for (CreateOrderRequest.Line line : request.items()) {
            quantities.merge(line.productId(), line.quantity(), Integer::sum);
        }

        // 1) Lock and check every line first, collecting all shortages.
        List<InventoryStock> stocks = new ArrayList<>();
        List<String> shortages = new ArrayList<>();
        for (Map.Entry<Long, Integer> entry : quantities.entrySet()) {
            Product product = productRepository.findById(entry.getKey())
                    .orElseThrow(() -> new IllegalArgumentException("Product not found: " + entry.getKey()));
            InventoryStock stock = stockRepository.findForUpdate(warehouse.getId(), product.getId()).orElse(null);
            int available = stock == null ? 0 : stock.getQuantityAvailable();
            if (available < entry.getValue()) {
                shortages.add(product.getName() + " (requested " + entry.getValue() + ", available " + available + ")");
            }
            stocks.add(stock);
        }
        if (!shortages.isEmpty()) {
            throw new IllegalArgumentException("Insufficient stock at " + warehouse.getCode() + ": "
                    + String.join("; ", shortages));
        }

        // 2) Every line is available: deduct, record the sale and build the order.
        SalesOrder order = new SalesOrder();
        order.setShopName(request.shopName().trim());
        order.setWarehouse(warehouse);
        order.setSource(SOURCE_AI_CHAT.equalsIgnoreCase(request.source()) ? SOURCE_AI_CHAT : SOURCE_MANUAL);
        order.setRawText(request.rawText());
        order.setStatus("CONFIRMED");

        BigDecimal total = BigDecimal.ZERO;
        for (InventoryStock stock : stocks) {
            int quantity = quantities.get(stock.getProduct().getId());
            stock.setQuantityAvailable(stock.getQuantityAvailable() - quantity);
            stockRepository.save(stock);
            writeSaleLedger(stock, quantity);

            OrderItem item = new OrderItem();
            item.setProduct(stock.getProduct());
            item.setQuantity(quantity);
            item.setUnitPrice(stock.getProduct().getUnitPrice());
            item.setLineTotal(stock.getProduct().getUnitPrice().multiply(BigDecimal.valueOf(quantity)));
            order.addItem(item);
            total = total.add(item.getLineTotal());
        }
        order.setTotalAmount(total);

        SalesOrder saved = orderRepository.save(order);
        saved.setOrderNumber(String.format("KS-%05d", saved.getId()));
        return OrderDto.from(saved);
    }

    @Transactional(readOnly = true)
    public List<OrderDto> listOrders() {
        return orderRepository.findAllByOrderByCreatedAtDescIdDesc().stream().map(OrderDto::from).toList();
    }

    @Transactional(readOnly = true)
    public OrderDto getOrder(Long id) {
        return orderRepository.findById(id).map(OrderDto::from)
                .orElseThrow(() -> new IllegalArgumentException("Order not found: " + id));
    }

    private void writeSaleLedger(InventoryStock stock, int quantity) {
        StockLedger entry = new StockLedger();
        entry.setProduct(stock.getProduct());
        entry.setSourceWarehouse(stock.getWarehouse());
        entry.setDestinationWarehouse(null);
        entry.setMovementType("SALE");
        entry.setQuantity(quantity);
        ledgerRepository.save(entry);
    }
}
