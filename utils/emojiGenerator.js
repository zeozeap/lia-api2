// Categorized emoji sets for different entities
const EMOJI_POOLS = {
    business: ['💼', '📊', '📈', '📉', '💹', '🏢', '🏪', '🏭', '🏗️', '🔧', '⚙️', '💡', '🎯', '🚀', '💎', '🌟', '🔥', '⭐', '💪', '🏆'],
    technology: ['💻', '🖥️', '⌨️', '🖱️', '📱', '🔌', '🎮', '🤖', '📡', '🔋', '💾', '🖨️', '📷', '🎥', '🔊', '🎵', '📺', '📻'],
    creative: ['🎨', '🎭', '🎪', '🎬', '🎤', '🎧', '🎼', '🎹', '🎸', '🥁', '🎺', '🎷', '📸', '🖼️', '✏️', '📝', '📚', '📖'],
    services: ['🛠️', '🔧', '🔨', '🔩', '🏠', '🏗️', '🚗', '✈️', '🚢', '🚚', '📦', '📬', '💌', '💬', '🤝', '✍️', '📋', '📎'],
    food: ['🍕', '🍔', '🌮', '🥗', '🍰', '☕', '🍵', '🍷', '🍺', '🥂', '🍽️', '👨‍🍳', '👩‍🍳', '🏪', '🛒', '🥑', '🍓', '🧁'],
    health: ['💊', '💉', '🩺', '🏥', '🧬', '🦷', '👁️', '🧠', '💪', '🏃', '🧘', '🌿', '💆', '💇', '🧴', '🫁', '❤️', '🩹'],
    education: ['📚', '🎓', '✏️', '📝', '🏫', '📖', '📕', '📗', '📘', '📙', '🔬', '🔭', '📐', '📏', '🧮', '🖊️', '📌', '📎'],
    finance: ['💰', '💵', '💶', '💷', '💴', '🏦', '💳', '💹', '📊', '📈', '📉', '🧾', '💸', '🪙', '📑', '🗂️', '🔐', '🛡️'],
    all: [] // Will be populated with all unique emojis
};

// Populate the 'all' pool
EMOJI_POOLS.all = [...new Set(Object.values(EMOJI_POOLS).flat())];

// Emoji data with labels for tooltips
const EMOJI_DATA = {
    '💼': 'Business', '📊': 'Analytics', '📈': 'Growth', '🚀': 'Rocket', '💎': 'Premium',
    '💻': 'Technology', '🎨': 'Creative', '🛠️': 'Service', '💰': 'Finance', '🏥': 'Healthcare',
    '📚': 'Education', '🍕': 'Food', '💊': 'Health', '🌟': 'Star', '🔥': 'Hot',
    '🎯': 'Target', '💪': 'Strength', '🤝': 'Partnership', '🔐': 'Security', '💡': 'Idea'
};

/**
 * Generate a random emoji for a given context
 * @param {string} context - 'client', 'product', or 'invoice'
 * @param {string} existingName - Name to check for semantic matching
 * @returns {string} - A random emoji
 */
const generateRandomEmoji = (context = 'client', existingName = '') => {
    let pool;
    
    switch(context) {
        case 'product':
            pool = [...EMOJI_POOLS.technology, ...EMOJI_POOLS.creative, ...EMOJI_POOLS.business];
            break;
        case 'invoice':
            pool = EMOJI_POOLS.finance;
            break;
        case 'client':
        default:
            pool = EMOJI_POOLS.all;
            break;
    }
    
    // Try semantic matching based on name keywords
    if (existingName) {
        const nameLower = existingName.toLowerCase();
        
        if (nameLower.includes('tech') || nameLower.includes('software') || nameLower.includes('web')) {
            pool = EMOJI_POOLS.technology;
        } else if (nameLower.includes('design') || nameLower.includes('creative') || nameLower.includes('art')) {
            pool = EMOJI_POOLS.creative;
        } else if (nameLower.includes('food') || nameLower.includes('restaurant') || nameLower.includes('cafe')) {
            pool = EMOJI_POOLS.food;
        } else if (nameLower.includes('health') || nameLower.includes('medical') || nameLower.includes('doctor')) {
            pool = EMOJI_POOLS.health;
        } else if (nameLower.includes('finance') || nameLower.includes('bank') || nameLower.includes('accounting')) {
            pool = EMOJI_POOLS.finance;
        } else if (nameLower.includes('school') || nameLower.includes('education') || nameLower.includes('learning')) {
            pool = EMOJI_POOLS.education;
        }
    }
    
    return pool[Math.floor(Math.random() * pool.length)];
};

/**
 * Get emoji data for display
 * @param {string} emoji 
 * @returns {object} - { emoji, label }
 */
const getEmojiData = (emoji) => {
    return {
        emoji,
        label: EMOJI_DATA[emoji] || 'Item'
    };
};

/**
 * Get all available emojis with labels
 * @returns {array} - Array of { emoji, label } objects
 */
const getAllEmojis = () => {
    return EMOJI_POOLS.all.map(emoji => getEmojiData(emoji));
};

module.exports = { generateRandomEmoji, getEmojiData, getAllEmojis, EMOJI_POOLS };