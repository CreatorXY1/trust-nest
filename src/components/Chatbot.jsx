import React, { useState, useEffect, useRef } from 'react';

const Chatbot = () => {
    const [messages, setMessages] = useState([
        { text: "Hello! I'm the Trust-Nest assistant. How can I help you with our escrow system today?", sender: 'bot' }
    ]);
    const [input, setInput] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const messagesEndRef = useRef(null);

    // Replace this with the actual URL from your Google Colab output
    const API_URL = 'https://shampoo-breeches-ladybug.ngrok-free.dev/chat';

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    };

    useEffect(() => {
        scrollToBottom();
    }, [messages]);

    const handleSend = async () => {
        if (!input.trim()) return;

        const userMsg = { text: input, sender: 'user' };
        setMessages((prev) => [...prev, userMsg]);
        setInput('');
        setIsLoading(true);

        try {
            const response = await fetch(API_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message: input }),
            });

            if (!response.ok) throw new Error('Server unreachable');

            const data = await response.json();
            setMessages((prev) => [...prev, { text: data.reply, sender: 'bot' }]);
        } catch (error) {
            setMessages((prev) => [...prev, {
                text: "I'm having trouble connecting to the Trust-Nest server. Please ensure the Colab notebook is running.",
                sender: 'bot'
            }]);
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div style={{
            position: 'fixed', bottom: '20px', right: '20px', width: '350px',
            maxHeight: '500px', backgroundColor: '#fff', borderRadius: '12px',
            boxShadow: '0 8px 24px rgba(0,0,0,0.15)', display: 'flex', flexDirection: 'column',
            fontFamily: '"DM Sans", sans-serif', border: '1px solid #e0e0e0', zIndex: 1000
        }}>
            <div style={{
                padding: '15px', borderBottom: '1px solid #eee', fontWeight: 'bold',
                backgroundColor: '#f8f9fa', borderTopLeftRadius: '12px', borderTopRightRadius: '12px',
                display: 'flex', justifyContent: 'space-between'
            }}>
                <span>🛡️ Trust-Nest Support</span>
            </div>

            <div style={{
                flex: 1, padding: '15px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px', minHeight: '300px'
            }}>
                {messages.map((msg, index) => (
                    <div key={index} style={{
                        alignSelf: msg.sender === 'user' ? 'flex-end' : 'flex-start',
                        backgroundColor: msg.sender === 'user' ? '#000' : '#f0f0f0',
                        color: msg.sender === 'user' ? '#fff' : '#333',
                        padding: '10px 14px', borderRadius: '18px', maxWidth: '85%', fontSize: '0.9rem',
                        lineHeight: '1.4'
                    }}>
                        {msg.text}
                    </div>
                ))}
                {isLoading && <div style={{ fontSize: '0.8rem', color: '#999', marginLeft: '5px' }}>Thinking...</div>}
                <div ref={messagesEndRef} />
            </div>

            <div style={{ padding: '15px', borderTop: '1px solid #eee', display: 'flex', gap: '8px' }}>
                <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyPress={(e) => e.key === 'Enter' && handleSend()}
                    placeholder="Ask a question..."
                    style={{ flex: 1, border: '1px solid #ddd', borderRadius: '20px', padding: '8px 15px', outline: 'none' }}
                />
                <button
                    onClick={handleSend}
                    disabled={isLoading}
                    style={{
                        backgroundColor: '#000', color: '#fff', border: 'none',
                        borderRadius: '20px', padding: '0 15px', cursor: 'pointer', opacity: isLoading ? 0.6 : 1
                    }}
                >
                    Send
                </button>
            </div>
        </div>
    );
};

export default Chatbot;