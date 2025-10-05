import { addToWishlist, getWishlistByCustomerId, removeAllFromWishlist, removeFromWishlist, updateWishlistItems } from "../controllers/WishList.controller.js";
import express from "express";
const router = express.Router();

router.route('/add-to-wishlist').post(addToWishlist);

router.route('/remove-from-wishlist').put(removeFromWishlist);

router.route('/remove-all-from-wishlist').post(removeAllFromWishlist);

router.route('/get-wishlist-by-customer-id/:id').get(getWishlistByCustomerId);

router.route('/update-wishlist-items').put(updateWishlistItems);

export default router