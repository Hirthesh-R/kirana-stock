package com.enterprise.inventory.demo;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import com.enterprise.inventory.model.InventoryStock;
import com.enterprise.inventory.model.StockLedger;
import com.enterprise.inventory.repository.InventoryStockRepository;
import com.enterprise.inventory.repository.StockLedgerRepository;

/**
 * Demo only: writes two weeks of made-up past sales into the ledger so reorder suggestions have
 * history to work with. Turned on by kirana.demo-history=true (set in the local profile only),
 * and skipped if the ledger already has sales. It does not change current stock levels.
 */
@Component
@ConditionalOnProperty(name = "kirana.demo-history", havingValue = "true")
public class DemoSalesHistorySeeder implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(DemoSalesHistorySeeder.class);
    private static final int DAYS = 14;

    private final InventoryStockRepository stockRepository;
    private final StockLedgerRepository ledgerRepository;

    public DemoSalesHistorySeeder(InventoryStockRepository stockRepository, StockLedgerRepository ledgerRepository) {
        this.stockRepository = stockRepository;
        this.ledgerRepository = ledgerRepository;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (ledgerRepository.countByMovementType("SALE") > 0) {
            return;
        }

        Random random = new Random(42); // fixed seed: the same demo history every time
        LocalDate today = LocalDate.now();
        List<StockLedger> entries = new ArrayList<>();

        for (InventoryStock stock : stockRepository.findAll()) {
            // fast movers have higher reorder levels, so use that as a rough guide to daily demand
            double baseDaily = stock.getProduct().getReorderThreshold() / 5.0;
            for (int day = DAYS; day >= 1; day--) {
                int sold = (int) Math.round(baseDaily * (0.5 + random.nextDouble()));
                if (sold == 0) {
                    continue;
                }
                StockLedger entry = new StockLedger();
                entry.setProduct(stock.getProduct());
                entry.setSourceWarehouse(stock.getWarehouse());
                entry.setMovementType("SALE");
                entry.setQuantity(sold);
                entry.setCreatedAt(today.minusDays(day).atTime(9 + random.nextInt(10), random.nextInt(60)));
                entries.add(entry);
            }
        }

        ledgerRepository.saveAll(entries);
        log.info("Demo data: added {} days of sales history ({} ledger rows)", DAYS, entries.size());
    }
}
