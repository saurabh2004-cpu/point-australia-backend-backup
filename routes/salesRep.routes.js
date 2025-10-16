import { Router } from "express";
import {
    createSalesRep,
    getAllSalesReps,
    getSalesRepById,
    updateSalesRep,
    deleteSalesRep,
    loginSalesRep,
    getSalesRepCustomers,
    addCustomerToSalesRep,
    removeCustomerFromSalesRep,
    getCurrentSalesRep,
    getCurrentUser,
    logoutSalesRep
} from "../controllers/salesRep.controller.js";
import verifySalesRep from "../middlewares/salesRepMiddleware.js";

const router = Router();

router.route('/create-sales-rep').post(createSalesRep);

router.route('/get-sales-reps').get(getAllSalesReps);

router.route('/get-sales-rep/:id').get(getSalesRepById);

router.route('/update-sales-rep/:id').put(updateSalesRep);

router.route('/delete-sales-rep/:id').delete(deleteSalesRep);

router.route('/login-sales-rep').post(loginSalesRep);

router.route('/get-sales-rep-customers/:id').get(getSalesRepCustomers);

router.route('/add-customer-to-sales-rep/:salesRepId').post(addCustomerToSalesRep);

router.route('/remove-customer-from-sales-rep/:id/:customerId').delete(removeCustomerFromSalesRep);

router.route('/get-current-sales-rep').get(verifySalesRep, getCurrentSalesRep);

router.route('/get-current-user/:id').get(verifySalesRep, getCurrentUser);

router.route('/logout-sales-rep').post(verifySalesRep, logoutSalesRep);





export default router