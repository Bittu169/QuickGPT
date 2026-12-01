
import axios from "axios";
import openai from "../configs/openai.js";
import Chat from "../models/Chat.js";
import User from "../models/User.js";
import imagekit from "../configs/imagekit.js";

// ==========================================
// TEXT-BASED AI CHAT MESSAGE CONTROLLER
// ==========================================

export const textMessageController = async (req, res) => {
    try {
        const userId = req.user._id;
        const { chatId, prompt } = req.body;

        // Validate input
        if (!chatId || !prompt || typeof prompt !== "string" || !prompt.trim()) {
            return res.status(400).json({
                success: false,
                message: "Chat ID and a valid prompt are required.",
            });
        }

        // Check credits
        if (req.user.credits < 1) {
            return res.json({
                success: false,
                message: "You don't have enough credits to use this feature",
            });
        }

        // Find chat
        const chat = await Chat.findOne({
            userId,
            _id: chatId,
        });

        if (!chat) {
            return res.status(404).json({
                success: false,
                message: "Chat not found",
            });
        }

        // Generate response using Google Gemini
        const completion = await openai.chat.completions.create({
            model: "gemini-2.5-flash",
            messages: [
                {
                    role: "user",
                    content: prompt.trim(),
                },
            ],
        });

        const aiContent = completion.choices?.[0]?.message?.content;

        if (!aiContent) {
            throw new Error("Gemini returned an empty response.");
        }

        // Save messages only after successful AI response
        const userMessage = {
            role: "user",
            content: prompt.trim(),
            timestamp: Date.now(),
            isImage: false,
        };

        const reply = {
            role: "assistant",
            content: aiContent,
            timestamp: Date.now(),
            isImage: false,
        };

        chat.messages.push(userMessage, reply);

        await chat.save();

        // Deduct credits only after successful response
        const updatedUser = await User.findOneAndUpdate(
            {
                _id: userId,
                credits: { $gte: 1 },
            },
            {
                $inc: { credits: -1 },
            },
            { new: true }
        );

        if (!updatedUser) {
            return res.status(400).json({
                success: false,
                message: "Insufficient credits.",
            });
        }

        return res.json({
            success: true,
            reply,
        });

    } catch (error) {
        console.error("Gemini Text Generation Error:", {
            message: error.message,
            status: error.status,
            code: error.code,
        });

        return res.status(500).json({
            success: false,
            message:
                error.status === 404
                    ? "Gemini API returned 404. Check your Gemini model name and API endpoint configuration."
                    : error.status === 401 || error.status === 403
                    ? "Gemini API authentication failed. Check your API key and permissions."
                    : error.message || "Failed to generate AI response.",
        });
    }
};


// ==========================================
// AI IMAGE GENERATION MESSAGE CONTROLLER
// ==========================================

export const imageMessageController = async (req, res) => {
    try {
        const userId = req.user._id;
        const { prompt, chatId, isPublished } = req.body;

        // Validate input
        if (!chatId || !prompt || typeof prompt !== "string" || !prompt.trim()) {
            return res.status(400).json({
                success: false,
                message: "Chat ID and a valid prompt are required.",
            });
        }

        // Check credits
        if (req.user.credits < 2) {
            return res.json({
                success: false,
                message: "You don't have enough credits to use this feature",
            });
        }

        // Find chat
        const chat = await Chat.findOne({
            userId,
            _id: chatId,
        });

        if (!chat) {
            return res.status(404).json({
                success: false,
                message: "Chat not found",
            });
        }

        // Check ImageKit configuration
        if (!process.env.IMAGEKIT_URL_ENDPOINT) {
            throw new Error("IMAGEKIT_URL_ENDPOINT is not configured.");
        }

        // Generate image using ImageKit
        const encodedPrompt = encodeURIComponent(prompt.trim());

        const generatedImageUrl =
            `${process.env.IMAGEKIT_URL_ENDPOINT}` +
            `/ik-genimg-prompt-${encodedPrompt}` +
            `/quickgpt/${Date.now()}.png?tr=w-800,h-800`;

        const aiImageResponse = await axios.get(generatedImageUrl, {
            responseType: "arraybuffer",
            timeout: 120000,
        });

        const base64Image =
            `data:image/png;base64,${Buffer.from(
                aiImageResponse.data
            ).toString("base64")}`;

        // Upload image to ImageKit
        const uploadResponse = await imagekit.upload({
            file: base64Image,
            fileName: `${Date.now()}.png`,
            folder: "quickgpt",
        });

        // Prepare messages
        const userMessage = {
            role: "user",
            content: prompt.trim(),
            timestamp: Date.now(),
            isImage: false,
        };

        const reply = {
            role: "assistant",
            content: uploadResponse.url,
            timestamp: Date.now(),
            isImage: true,
            isPublished: Boolean(isPublished),
        };

        // Save messages
        chat.messages.push(userMessage, reply);

        await chat.save();

        // Deduct credits
        const updatedUser = await User.findOneAndUpdate(
            {
                _id: userId,
                credits: { $gte: 2 },
            },
            {
                $inc: { credits: -2 },
            },
            { new: true }
        );

        if (!updatedUser) {
            return res.status(400).json({
                success: false,
                message: "Insufficient credits.",
            });
        }

        return res.json({
            success: true,
            reply,
        });

    } catch (error) {
        console.error("Image Generation Error:", {
            message: error.message,
            status: error.response?.status,
            data: error.response?.data,
        });

        return res.status(500).json({
            success: false,
            message: error.response?.data?.message ||
                error.message ||
                "Failed to generate image.",
        });
    }
};
