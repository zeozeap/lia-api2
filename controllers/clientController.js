const Client = require('../models/Client');
const { generateRandomEmoji } = require('../utils/emojiGenerator');

const getClients = async (req, res) => {
    try {
        const clients = await Client.find({ user: req.user._id }).sort({ name: 1 });
        res.json(clients);
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
};

const getClient = async (req, res) => {
    try {
        const client = await Client.findOne({ _id: req.params.id, user: req.user._id });
        if (!client) return res.status(404).json({ message: 'Client not found' });
        res.json(client);
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
};

const createClient = async (req, res) => {
    try {
        const { name, email, phone, address, company } = req.body;
        const existingClient = await Client.findOne({ user: req.user._id, email });
        if (existingClient) return res.status(400).json({ message: 'A client with this email already exists' });
        
        const visualEmoji = generateRandomEmoji('client', name || company);
        const client = await Client.create({ user: req.user._id, name, email, phone, address, company, visualEmoji });
        res.status(201).json(client);
    } catch (error) {
        res.status(400).json({ message: 'Invalid client data', error: error.message });
    }
};

const updateClient = async (req, res) => {
    try {
        const client = await Client.findOneAndUpdate({ _id: req.params.id, user: req.user._id }, { $set: req.body }, { new: true, runValidators: true });
        if (!client) return res.status(404).json({ message: 'Client not found' });
        res.json(client);
    } catch (error) {
        res.status(400).json({ message: 'Invalid client data', error: error.message });
    }
};

const deleteClient = async (req, res) => {
    try {
        const client = await Client.findOneAndDelete({ _id: req.params.id, user: req.user._id });
        if (!client) return res.status(404).json({ message: 'Client not found' });
        res.json({ message: 'Client deleted successfully' });
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
};

module.exports = { getClients, getClient, createClient, updateClient, deleteClient };