import { Router } from "express";
import { addToCart, clearCart, getCartByCustomerId, removeFromCart, updateQuantityInCart, removeOutOfStockItems } from "../controllers/Cart.controller.js";
const router = Router();

router.route('/add-to-cart').post(addToCart);

router.route('/remove-from-cart/:customerId/:productId').put(removeFromCart);

router.route('/update-quantity-in-cart').post(updateQuantityInCart);

router.route('/clear-cart/:customerId').delete(clearCart);

router.route('/get-cart-by-customer-id/:customerId').get(getCartByCustomerId);

router.route('/remove-out-of-stock-items/:customerId').delete(removeOutOfStockItems);

export default router