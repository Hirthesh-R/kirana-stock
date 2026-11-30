-- Kirana Stock demo data: an FMCG distributor in Chennai with four hubs that supply kirana shops.
INSERT IGNORE INTO warehouses (id, code, name, location, capacity) VALUES
(1, 'CHN-ANN-01', 'Anna Nagar Hub', 'Chennai - Anna Nagar', 6000),
(2, 'CHN-TNR-02', 'T Nagar Hub', 'Chennai - T Nagar', 5000),
(3, 'CHN-VEL-03', 'Velachery Hub', 'Chennai - Velachery', 4500),
(4, 'CHN-TBM-04', 'Tambaram Hub', 'Chennai - Tambaram', 4000);

INSERT IGNORE INTO products (id, sku, name, category, unit_price, reorder_threshold) VALUES
(1,  'STP-001', 'Whole Wheat Atta 5 kg',         'Staples',       265.00, 40),
(2,  'STP-002', 'Sona Masoori Rice 10 kg',       'Staples',       720.00, 30),
(3,  'STP-003', 'Sugar 1 kg',                    'Staples',        48.00, 60),
(4,  'STP-004', 'Toor Dal 1 kg',                 'Staples',       165.00, 40),
(5,  'OIL-001', 'Sunflower Oil 1 L',             'Edible Oils',   155.00, 50),
(6,  'OIL-002', 'Groundnut Oil 1 L',             'Edible Oils',   210.00, 30),
(7,  'SNK-001', 'Glucose Biscuits 250 g',        'Snacks',         30.00, 120),
(8,  'SNK-002', 'Salted Potato Chips 52 g',      'Snacks',         20.00, 150),
(9,  'BEV-001', 'Filter Coffee Powder 500 g',    'Beverages',     290.00, 25),
(10, 'BEV-002', 'Tea Powder 250 g',              'Beverages',     135.00, 40),
(11, 'PRC-001', 'Bath Soap 100 g (Pack of 4)',   'Personal Care', 160.00, 60),
(12, 'PRC-002', 'Toothpaste 150 g',              'Personal Care',  99.00, 40),
(13, 'HMC-001', 'Detergent Powder 1 kg',         'Home Care',     120.00, 50),
(14, 'HMC-002', 'Dishwash Bar 200 g',            'Home Care',      25.00, 80);

-- quantity per hub (a few are deliberately low so the heatmap shows warnings and critical items)
INSERT IGNORE INTO inventory_stocks (warehouse_id, product_id, quantity_available) VALUES
(1, 1, 180), (1, 2, 95),  (1, 3, 240), (1, 4, 130), (1, 5, 160), (1, 6, 70),  (1, 7, 420),
(1, 8, 510), (1, 9, 60),  (1, 10, 110),(1, 11, 150),(1, 12, 95), (1, 13, 140),(1, 14, 260),
(2, 1, 140), (2, 2, 70),  (2, 3, 55),  (2, 4, 90),  (2, 5, 120), (2, 6, 45),  (2, 7, 300),
(2, 8, 380), (2, 9, 48),  (2, 10, 85), (2, 11, 120),(2, 12, 70), (2, 13, 95), (2, 14, 190),
(3, 1, 90),  (3, 2, 40),  (3, 3, 25),  (3, 4, 60),  (3, 5, 22),  (3, 6, 35),  (3, 7, 260),
(3, 8, 310), (3, 9, 30),  (3, 10, 65), (3, 11, 95), (3, 12, 55), (3, 13, 70), (3, 14, 150),
(4, 1, 75),  (4, 2, 35),  (4, 3, 90),  (4, 4, 45),  (4, 5, 80),  (4, 6, 28),  (4, 7, 55),
(4, 8, 140), (4, 9, 26),  (4, 10, 44), (4, 11, 70), (4, 12, 18), (4, 13, 60), (4, 14, 110);
