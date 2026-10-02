INSERT IGNORE INTO warehouses (id, code, name, location, capacity) VALUES
(1, 'WH-NORTH-01', 'North Hub', 'Delhi', 5000),
(2, 'WH-WEST-02', 'West Hub', 'Mumbai', 4000),
(3, 'WH-SOUTH-03', 'South Hub', 'Bengaluru', 6000),
(4, 'WH-EAST-04', 'East Hub', 'Kolkata', 3500);

INSERT IGNORE INTO products (id, sku, name, category, unit_price, reorder_threshold) VALUES
(1, 'LAP-001', 'Business Laptop 14', 'Laptops', 55000.00, 20),
(2, 'LAP-002', 'Gaming Laptop 15', 'Laptops', 95000.00, 10),
(3, 'MON-001', '24 inch LED Monitor', 'Monitors', 12000.00, 15),
(4, 'MON-002', '27 inch 4K Monitor', 'Monitors', 32000.00, 10),
(5, 'ACC-001', 'Wireless Mouse', 'Accessories', 800.00, 50),
(6, 'ACC-002', 'Mechanical Keyboard', 'Accessories', 3500.00, 30);

INSERT IGNORE INTO inventory_stocks (warehouse_id, product_id, quantity_available) VALUES
(1, 1, 8),   (1, 2, 25),  (1, 3, 40),  (1, 4, 6),   (1, 5, 120), (1, 6, 45),
(2, 1, 18),  (2, 2, 12),  (2, 3, 9),   (2, 4, 20),  (2, 5, 30),  (2, 6, 60),
(3, 1, 60),  (3, 2, 30),  (3, 3, 55),  (3, 4, 25),  (3, 5, 200), (3, 6, 80),
(4, 1, 35),  (4, 2, 5),   (4, 3, 22),  (4, 4, 14),  (4, 5, 15),  (4, 6, 28);