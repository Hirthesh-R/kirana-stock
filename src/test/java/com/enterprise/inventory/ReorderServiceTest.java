package com.enterprise.inventory;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.annotation.Transactional;

import com.enterprise.inventory.dto.ReorderSuggestionDto;
import com.enterprise.inventory.model.InventoryStock;
import com.enterprise.inventory.model.StockLedger;
import com.enterprise.inventory.repository.InventoryStockRepository;
import com.enterprise.inventory.repository.StockLedgerRepository;
import com.enterprise.inventory.service.ReorderService;

/**
 * Uses the seeded demo stock (data.sql) on H2. The test profile has no demo sales history,
 * so each test adds exactly the sales it needs and is rolled back afterwards.
 * Anna Nagar (hub 1) has 240 Sugar 1 kg (product 3, Rs 48, reorder level 60); Velachery (hub 3) has 25.
 */
@SpringBootTest
@Transactional
class ReorderServiceTest {

    private static final long ANNA_NAGAR = 1L;
    private static final long VELACHERY = 3L;
    private static final long SUGAR = 3L;

    @Autowired private ReorderService reorderService;
    @Autowired private InventoryStockRepository stockRepository;
    @Autowired private StockLedgerRepository ledgerRepository;

    private void recordSale(long warehouseId, long productId, int quantity, LocalDateTime when) {
        InventoryStock stock = stockRepository.findByWarehouseIdAndProductId(warehouseId, productId).orElseThrow();
        StockLedger entry = new StockLedger();
        entry.setProduct(stock.getProduct());
        entry.setSourceWarehouse(stock.getWarehouse());
        entry.setMovementType("SALE");
        entry.setQuantity(quantity);
        entry.setCreatedAt(when);
        ledgerRepository.save(entry);
    }

    private ReorderSuggestionDto find(List<ReorderSuggestionDto> list, long warehouseId, long productId) {
        return list.stream()
                .filter(s -> s.warehouseId() == warehouseId && s.productId() == productId)
                .findFirst().orElse(null);
    }

    @Test
    void belowReorderLevelWithNoSalesTopsUpToTwiceTheLevel() {
        ReorderSuggestionDto sugar = find(reorderService.suggestions(), VELACHERY, SUGAR);

        assertThat(sugar).isNotNull();
        assertThat(sugar.urgency()).isEqualTo("CRITICAL");        // 25 is under half of 60
        assertThat(sugar.daysOfCover()).isNull();                // no sales, so no rate
        assertThat(sugar.suggestedQuantity()).isEqualTo(95);     // 2 x 60 - 25
        assertThat(sugar.estimatedCost()).isEqualByComparingTo(new BigDecimal("4560.00")); // 95 x 48
    }

    @Test
    void fastSalesFlagHealthyStockThatWillRunOutThisWeek() {
        recordSale(ANNA_NAGAR, SUGAR, 560, LocalDateTime.now().minusDays(2)); // 40 a day over 14 days

        ReorderSuggestionDto sugar = find(reorderService.suggestions(), ANNA_NAGAR, SUGAR);

        assertThat(sugar).isNotNull();
        assertThat(sugar.avgDailySales()).isEqualByComparingTo("40.0");
        assertThat(sugar.daysOfCover()).isEqualByComparingTo("6.0");  // 240 / 40
        assertThat(sugar.urgency()).isEqualTo("HIGH");
        assertThat(sugar.suggestedQuantity()).isEqualTo(380);         // 14 x 40 + 60 - 240
        assertThat(sugar.reason()).contains("about 6 days");
    }

    @Test
    void runningOutBeforeADeliveryIsCritical() {
        recordSale(ANNA_NAGAR, SUGAR, 1400, LocalDateTime.now().minusDays(1)); // 100 a day, 2.4 days left

        ReorderSuggestionDto sugar = find(reorderService.suggestions(), ANNA_NAGAR, SUGAR);

        assertThat(sugar.urgency()).isEqualTo("CRITICAL");
        assertThat(sugar.daysOfCover()).isEqualByComparingTo("2.4");
    }

    @Test
    void ignoresSalesOlderThanTheWindowAndHealthyStock() {
        recordSale(ANNA_NAGAR, SUGAR, 10_000, LocalDateTime.now().minusDays(30));

        assertThat(find(reorderService.suggestions(), ANNA_NAGAR, SUGAR)).isNull();
    }

    @Test
    void mostUrgentComeFirst() {
        List<ReorderSuggestionDto> list = reorderService.suggestions();

        assertThat(list).isNotEmpty();
        int firstHigh = list.stream().map(ReorderSuggestionDto::urgency).toList().indexOf("HIGH");
        if (firstHigh >= 0) {
            assertThat(list.subList(firstHigh, list.size())).allMatch(s -> s.urgency().equals("HIGH"));
        }
    }
}
