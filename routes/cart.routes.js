import { Router } from "express";
import {
    addToCart,
    clearCart,
    getCartByCustomerId,
    removeFromCart,
    updateQuantityInCart,
    removeOutOfStockItems,
    getPaginatedCartByCustomerId,
    getAllUsersWithCartItems,
    removeMultipleFromCart
} from "../controllers/Cart.controller.js";
import verifyJwt from "../middlewares/user.middleware.js";
const router = Router();

router.route('/add-to-cart').post(addToCart);

router.route('/remove-from-cart/:customerId').put(removeFromCart);

router.route('/update-quantity-in-cart').post(updateQuantityInCart);

router.route('/clear-cart/:customerId').delete(clearCart);

router.route('/get-cart-by-customer-id/:customerId').get(getCartByCustomerId);

router.route('/remove-out-of-stock-items/:customerId').delete(removeOutOfStockItems);

router.route('/get-paginated-cart-by-customer-id/:customerId').get(verifyJwt, getPaginatedCartByCustomerId);

router.route('/get-all-users-with-cart-items').get(getAllUsersWithCartItems);

router.route('/remove-multiple-from-cart/:customerId').put(removeMultipleFromCart);

export default router