import mongoose from "mongoose";
import User from "../models/userModel.js";
import Category from "../models/categoryModel.js";
import Campaign from "../models/campaignModel.js";
import Contact from "../models/contactModel.js";

export const getAllData = async (req, res) => {
    try {
        const [categories, campaigns, users] = await Promise.all([
            Category.find().sort({ createdAt: -1 }),
            Campaign.find().sort({ createdAt: -1 }),
            User.find().sort({ createdAt: -1 })
        ]);

        return res.status(200).json({
            success: true,
            message: "Data fetched successfully",
            data: {
                categories,
                campaigns,
                users
            }
        });

    } catch (error) {
        console.error("Get All Data Error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error"
        });
    }
};



export const getDashboardStats = async (req, res) => {
    try {
        const { userId, campaignId, categoryId } = req.query;

        // Validate IDs
        for (const [key, value] of Object.entries({
            userId,
            campaignId,
            categoryId
        })) {
            if (value && !mongoose.Types.ObjectId.isValid(value)) {
                return res.status(400).json({
                    success: false,
                    message: `Invalid ${key}`
                });
            }
        }

        let categoryIds = [];
        let campaignIds = [];

        // 1. Find categories belonging to user
        if (userId) {
            const categories = await Category.find({
                userId: new mongoose.Types.ObjectId(userId)
            }).select("_id");

            categoryIds = categories.map(item => item._id);

            // No categories means no matching contacts
            if (categoryIds.length === 0) {
                return res.status(200).json({
                    success: true,
                    data: {
                        totalCall: 0,
                        totalUnCall: 0,
                        pickupRate: 0,
                        meetingBook: 0,
                        pickup: 0,
                        busyNR: 0
                    }
                });
            }
        }

        // 2. Find campaigns belonging to categories
        if (userId || categoryId) {
            const categoryFilter = {};

            if (userId) {
                categoryFilter._id = { $in: categoryIds };
            }

            if (categoryId) {
                categoryFilter._id = new mongoose.Types.ObjectId(categoryId);
            }

            const categories = await Category.find(categoryFilter)
                .select("_id");

            const validCategoryIds = categories.map(item => item._id);

            // Resolve campaigns
            const campaigns = await Campaign.find({
                categoryId: { $in: validCategoryIds }
            }).select("_id");

            campaignIds = campaigns.map(item => item._id);
        }

        // 3. Build contact filters
        const contactFilter = {};

        if (userId || categoryId) {
            const validCategoryIds = categoryId
                ? [new mongoose.Types.ObjectId(categoryId)]
                : categoryIds;

            contactFilter.categoryID = {
                $in: validCategoryIds
            };

            if (userId || categoryId) {
                contactFilter.$or = [
                    {
                        campaignID: {
                            $in: campaignIds
                        }
                    },
                    {
                        campaignID: null
                    }
                ];
            }
        }

        if (campaignId) {
            const campaign = await Campaign.findById(campaignId)
                .select("categoryId");

            if (!campaign) {
                return res.status(200).json({
                    success: true,
                    data: {
                        totalCall: 0,
                        totalUnCall: 0,
                        pickupRate: 0,
                        meetingBook: 0,
                        pickup: 0,
                        busyNR: 0
                    }
                });
            }

            // Campaign must belong to selected user/category
            if (
                userId &&
                !categoryIds.some(
                    id => id.toString() === campaign.categoryId?.toString()
                )
            ) {
                return res.status(200).json({
                    success: true,
                    data: {
                        totalCall: 0,
                        totalUnCall: 0,
                        pickupRate: 0,
                        meetingBook: 0,
                        pickup: 0,
                        busyNR: 0
                    }
                });
            }

            if (
                categoryId &&
                campaign.categoryId?.toString() !== categoryId
            ) {
                return res.status(200).json({
                    success: true,
                    data: {
                        totalCall: 0,
                        totalUnCall: 0,
                        pickupRate: 0,
                        meetingBook: 0,
                        pickup: 0,
                        busyNR: 0
                    }
                });
            }

            contactFilter.campaignID = new mongoose.Types.ObjectId(campaignId);
        }

        // 4. Aggregate dashboard statistics
        const stats = await Contact.aggregate([
            {
                $match: contactFilter
            },
            {
                $group: {
                    _id: null,

                    totalCall: {
                        $sum: {
                            $cond: [
                                { $eq: ["$state", "Called"] },
                                1,
                                0
                            ]
                        }
                    },

                    totalUnCall: {
                        $sum: {
                            $cond: [
                                { $eq: ["$state", "Not Called"] },
                                1,
                                0
                            ]
                        }
                    },

                    pickup: {
                        $sum: {
                            $cond: [
                                { $eq: ["$response", "Pickup"] },
                                1,
                                0
                            ]
                        }
                    },

                    busyNR: {
                        $sum: {
                            $cond: [
                                {
                                    $in: [
                                        "$response",
                                        ["Busy", "Not Responding"]
                                    ]
                                },
                                1,
                                0
                            ]
                        }
                    },

                    meetingBook: {
                        $sum: {
                            $cond: [
                                { $eq: ["$result", "Meeting Book"] },
                                1,
                                0
                            ]
                        }
                    }
                }
            },
            {
                $project: {
                    _id: 0,
                    totalCall: 1,
                    totalUnCall: 1,
                    pickup: 1,
                    busyNR: 1,
                    meetingBook: 1,
                    pickupRate: {
                        $cond: [
                            { $gt: ["$totalCall", 0] },
                            {
                                $multiply: [
                                    {
                                        $divide: [
                                            "$pickup",
                                            "$totalCall"
                                        ]
                                    },
                                    100
                                ]
                            },
                            0
                        ]
                    }
                }
            }
        ]);

        const data = stats[0] || {
            totalCall: 0,
            totalUnCall: 0,
            pickup: 0,
            busyNR: 0,
            meetingBook: 0,
            pickupRate: 0
        };

        return res.status(200).json({
            success: true,
            message: "Dashboard statistics fetched successfully",
            data
        });

    } catch (error) {
        console.error("Dashboard Stats Error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error"
        });
    }
};

export const getPositionContacts = async (req, res) => {
    try {
        const {
            userId,
            categoryId,
            campaignId,
            position
        } = req.query;

        // Validate position
        const allowedPositions = ["state", "response", "result"];

        if (!allowedPositions.includes(position)) {
            return res.status(400).json({
                success: false,
                message: "Position must be state, response, or result"
            });
        }

        // Validate IDs
        for (const [key, value] of Object.entries({
            userId,
            categoryId,
            campaignId
        })) {
            if (value && !mongoose.Types.ObjectId.isValid(value)) {
                return res.status(400).json({
                    success: false,
                    message: `Invalid ${key}`
                });
            }
        }

        const filter = {};

        // User filter: resolve user's categories
        if (userId) {
            const categories = await Category.find({
                userId: new mongoose.Types.ObjectId(userId)
            }).select("_id");

            const categoryIds = categories.map(item => item._id);

            if (categoryIds.length === 0) {
                return res.status(200).json({
                    success: true,
                    count: 0,
                    contacts: []
                });
            }

            filter.categoryID = { $in: categoryIds };
        }

        // Category filter
        if (categoryId) {
            filter.categoryID = new mongoose.Types.ObjectId(categoryId);
        }

        // Campaign filter
        if (campaignId) {
            filter.campaignID = new mongoose.Types.ObjectId(campaignId);
        }

        // Selected position must not be null
        filter[position] = { $ne: null };

        const contacts = await Contact.find(filter)
            .select("name website phone state response result notes ContactOfDate categoryID campaignID followUpDate")
            .populate("categoryID", "name")
            .populate("campaignID", "name")
            .sort({ updatedAt: -1 });

        return res.status(200).json({
            success: true,
            count: contacts.length,
            contacts
        });

    } catch (error) {
        console.error("Get Position Contacts Error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error"
        });
    }
};
