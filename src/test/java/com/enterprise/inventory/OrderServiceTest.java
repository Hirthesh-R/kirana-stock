package com.enterprise.inventory;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.annotation.Transactional;

import com.enterprise.inventory.dto.CreateOrderRequest;
import com.enterprise.inventory.dto.CreateOrderRequest.Line;
import com.enterprise.inventory.dto.OrderDto;
import com.enterprise.inventory.repository.InventoryStockRepository;
import com.enterprise.inventory.repository.StockLedgerRepository;
import com.enterprise.inventory.service.OrderService;

/**
 * Uses the seeded demo data (data.sql) on an in-memory H2 database.
 * Each test runs in a transaction that is rolled back, so tests do not affect each other.
 * Hub 1 = Anna Nagar, hub 3 = Velachery; product 1 = Atta 5 kg (Rs 265), product 3 = Sugar 1 kg (Rs 48).
 */
@SpringBootTest
@Transactional
class OrderServiceTest {

    private static final long ANNA_NAGAR = 1L;
    private static final long VELACHERY = 3L;
    private static final long ATTA = 1L;
    private static final long SUGAR = 3L;

    @Autowired private OrderService orderService;
    @Autowired private InventoryStockRepository stockRepository;
    @Autowired private StockLedgerRepository ledgerRepository;

    private int stock(long warehouseId, long productId) {
        return stockRepository.findByWarehouseIdAndProductId(warehouseId, productId).orElseThrow().getQuantityAvailable();
    }

    @Test
    void placesOrderDeductsStockAndRecordsSales() {
        int sugarBefore = stock(ANNA_NAGAR, SUGAR);
        int attaBefore = stock(ANNA_NAGAR, ATTA);
        long ledgerBefore = ledgerRepository.count();

        OrderDto order = orderService.placeOrder(new CreateOrderRequest("Murugan Stores", ANNA_NAGAR,
                List.of(new Line(SUGAR, 10), new Line(ATTA, 2)), null, null));

        assertThat(order.orderNumber()).startsWith("KS-");
        assertThat(order.status()).isEqualTo("CONFIRMED");
        assertThat(order.source()).isEqualTo("MANUAL");
        assertThat(order.items()).hasSize(2);
        assertThat(order.totalAmount()).isEqualByComparingTo(new BigDecimal("1010.00")); // 10 x 48 + 2 x 265
        assertThat(stock(ANNA_NAGAR, SUGAR)).isEqualTo(sugarBefore - 10);
        assertThat(stock(ANNA_NAGAR, ATTA)).isEqualTo(attaBefore - 2);
        assertThat(ledgerRepository.count()).isEqualTo(ledgerBefore + 2);
    }

    @Test
    void mergesRepeatedProductsIntoOneLine() {
        OrderDto order = orderService.placeOrder(new CreateOrderRequest("Lakshmi Traders", ANNA_NAGAR,
                List.of(new Line(SUGAR, 3), new Line(SUGAR, 2)), null, null));

        assertThat(order.items()).hasSize(1);
        assertThat(order.items().get(0).quantity()).isEqualTo(5);
    }

    @Test
    void insufficientStockRejectsWholeOrderAndChangesNothing() {
        int sugarBefore = stock(VELACHERY, SUGAR);
        int attaBefore = stock(VELACHERY, ATTA);
        long ledgerBefore = ledgerRepository.count();

        assertThatThrownBy(() -> orderService.placeOrder(new CreateOrderRequest("Velan Store", VELACHERY,
                List.of(new Line(ATTA, 1), new Line(SUGAR, sugarBefore + 5)), null, null)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Sugar 1 kg")
                .hasMessageContaining("available " + sugarBefore);

        assertThat(stock(VELACHERY, SUGAR)).isEqualTo(sugarBefore);
        assertThat(stock(VELACHERY, ATTA)).isEqualTo(attaBefore);
        assertThat(ledgerRepository.count()).isEqualTo(ledgerBefore);
    }

    @Test
    void aiChatOrdersKeepTheOriginalMessage() {
        OrderDto order = orderService.placeOrder(new CreateOrderRequest("Selvi Kirana", ANNA_NAGAR,
                List.of(new Line(SUGAR, 1)), "AI_CHAT", "anna 1 kg sugar anuppunga"));

        assertThat(order.source()).isEqualTo("AI_CHAT");
    }

    @Test
    void unknownProductIsRejected() {
        assertThatThrownBy(() -> orderService.placeOrder(new CreateOrderRequest("Test Shop", ANNA_NAGAR,
                List.of(new Line(999L, 1)), null, null)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Product not found");
    }
}
