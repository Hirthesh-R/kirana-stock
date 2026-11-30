package com.enterprise.inventory.controller;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.enterprise.inventory.dto.CreateOrderRequest;
import com.enterprise.inventory.dto.DraftOrderDto;
import com.enterprise.inventory.dto.OrderDto;
import com.enterprise.inventory.dto.ParseOrderRequest;
import com.enterprise.inventory.service.OrderParseService;
import com.enterprise.inventory.service.OrderService;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/v1/orders")
public class OrderController {

    private final OrderService orderService;
    private final OrderParseService parseService;

    public OrderController(OrderService orderService, OrderParseService parseService) {
        this.orderService = orderService;
        this.parseService = parseService;
    }

    /** AI step: turn a chat message into a draft order for a person to review. Changes no data. */
    @PostMapping("/parse")
    public ResponseEntity<DraftOrderDto> parse(@Valid @RequestBody ParseOrderRequest request) {
        return ResponseEntity.ok(parseService.parse(request));
    }

    @PostMapping
    public ResponseEntity<OrderDto> create(@Valid @RequestBody CreateOrderRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(orderService.placeOrder(request));
    }

    @GetMapping
    public ResponseEntity<List<OrderDto>> list() {
        return ResponseEntity.ok(orderService.listOrders());
    }

    @GetMapping("/{id}")
    public ResponseEntity<OrderDto> get(@PathVariable Long id) {
        return ResponseEntity.ok(orderService.getOrder(id));
    }
}
