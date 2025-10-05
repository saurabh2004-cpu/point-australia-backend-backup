import { Router } from "express";
import { addToCart, clearCart, getCartByCustomerId, removeFromCart, updateQuantityInCart } from "../controllers/Cart.controller.js";
const router = Router();

router.route('/add-to-cart').post(addToCart);

router.route('/remove-from-cart/:customerId/:productId').put(removeFromCart);

router.route('/update-quantity-in-cart').post(updateQuantityInCart);

router.route('/clear-cart/:customerId').delete(clearCart);

router.route('/get-cart-by-customer-id/:customerId').get(getCartByCustomerId);

export default router