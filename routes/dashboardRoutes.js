
import express from "express";
import {
    getAllData,
    getDashboardStats,
    getPositionContacts
} from "../controllers/dashboardController.js";

const router = express.Router();

router.get("/all-data", getAllData);
router.get("/dashboard-stats",getDashboardStats);

router.get("/position-contacts",getPositionContacts);
export default router;
