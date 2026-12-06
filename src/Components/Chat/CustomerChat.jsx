import { useEffect, useRef, useState } from "react";
import { askCustomerAssistant } from "../../Services/CustomerModel.js";

const INITIAL_GREETING = "Hi! I'm your landscaping assistant. I can help answer questions about our services, scheduling, billing, and general lawn care. What can I help you with today?";

export default function CustomerChat() {
    const [isOpen, setIsOpen] = useState(false);
    const [draft, setDraft] = useState("");
    const [messages, setMessages] = useState([]);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const isSubmittingRef = useRef(false);
    const launcherRef = useRef(null);
    const dialogRef = useRef(null);
    const inputRef = useRef(null);

    useEffect(() => {
        if (isOpen) {
            inputRef.current?.focus();
        }
    }, [isOpen]);

    useEffect(() => {
        if (!isOpen) {
            return undefined;
        }

        function handleKeyDown(event) {
            if (event.key === "Escape") {
                event.preventDefault();
                setIsOpen(false);
                launcherRef.current?.focus();
                return;
            }

            if (event.key === "Tab") {
                const focusableElements = dialogRef.current?.querySelectorAll(
                    'button:not(:disabled), input:not(:disabled), [href], [tabindex]:not([tabindex="-1"])'
                );
                if (!focusableElements?.length) {
                    return;
                }

                const firstElement = focusableElements[0];
                const lastElement = focusableElements[focusableElements.length - 1];
                if (event.shiftKey && document.activeElement === firstElement) {
                    event.preventDefault();
                    lastElement.focus();
                } else if (!event.shiftKey && document.activeElement === lastElement) {
                    event.preventDefault();
                    firstElement.focus();
                }
            }
        }

        document.addEventListener("keydown", handleKeyDown);
        return () => document.removeEventListener("keydown", handleKeyDown);
    }, [isOpen]);

    function handleClose() {
        setIsOpen(false);
        launcherRef.current?.focus();
    }

    function handleClear() {
        if (!isSubmittingRef.current) {
            setMessages([]);
            setDraft("");
        }
    }

    async function handleSubmit(event) {
        event.preventDefault();
        if (isSubmittingRef.current) {
            return;
        }

        const message = draft.trim();
        if (!message) {
            return;
        }

        isSubmittingRef.current = true;
        setIsSubmitting(true);
        setMessages((currentMessages) => [
            ...currentMessages,
            { id: crypto.randomUUID(), role: "user", text: message },
        ]);
        setDraft("");

        try {
            const history = messages
                .filter((item) => !item.error)
                .slice(-20)
                .map(({ role, text }) => ({ role, content: text }));
            const response = await askCustomerAssistant(message, history);
            setMessages((currentMessages) => [
                ...currentMessages,
                {
                    id: crypto.randomUUID(),
                    role: "assistant",
                    text: response,
                },
            ]);
        } catch (error) {
            const knownMessage = [
                "Your session has expired. Please sign in again.",
                "Conversation history is invalid or too long. Start a new chat to continue.",
            ].includes(error?.message);
            const text = knownMessage
                ? error.message
                : "Sorry, I'm having trouble answering right now. Please try again in a moment.";
            setMessages((currentMessages) => [
                ...currentMessages,
                { id: crypto.randomUUID(), role: "assistant", text, error: true },
            ]);
        } finally {
            isSubmittingRef.current = false;
            setIsSubmitting(false);
            inputRef.current?.focus();
        }
    }

    return (
        <>
            <button
                ref={launcherRef}
                className="customer-chat-launcher"
                type="button"
                aria-haspopup="dialog"
                aria-expanded={isOpen}
                onClick={() => setIsOpen(true)}
            >
                Help
            </button>

            {isOpen && (
                <div className="customer-chat-backdrop">
                    <section
                        ref={dialogRef}
                        className="customer-chat-panel"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="customer-chat-title"
                        onClick={(event) => event.stopPropagation()}
                    >
                        <header className="customer-chat-header">
                            <div>
                                <p className="customer-chat-eyebrow">Customer help</p>
                                <h2 id="customer-chat-title">Landscaping assistant</h2>
                            </div>
                            <div className="customer-chat-actions">
                                <button
                                    className="customer-chat-clear"
                                    type="button"
                                    onClick={handleClear}
                                    disabled={messages.length === 0 || isSubmitting}
                                >
                                    New chat
                                </button>
                                <button
                                    className="customer-chat-close"
                                    type="button"
                                    aria-label="Close chat"
                                    onClick={handleClose}
                                >
                                    <span aria-hidden="true">&times;</span>
                                </button>
                            </div>
                        </header>

                        <p className="customer-chat-notice" role="status">
                            Ask about services, scheduling, billing, or lawn care. This chat
                            cannot complete appointments, payments, or service requests.
                        </p>

                        <div
                            className="customer-chat-conversation"
                            aria-label="Conversation"
                            aria-live="polite"
                        >
                            <div className="customer-chat-welcome">
                                <strong>Landscaping assistant</strong>
                                <p>{INITIAL_GREETING}</p>
                            </div>
                            {messages.length > 0 && (
                                <div className="customer-chat-messages">
                                    {messages.map((message) => (
                                        <article
                                            className={`customer-chat-message customer-chat-message--${message.role}`}
                                            key={message.id}
                                        >
                                            <span>{message.role === "user" ? "You" : "Assistant"}</span>
                                            <p>{message.text}</p>
                                        </article>
                                    ))}
                                </div>
                            )}
                            {isSubmitting && (
                                <article
                                    className="customer-chat-message customer-chat-message--assistant"
                                    role="status"
                                >
                                    <span>Assistant</span>
                                    <p>Thinking...</p>
                                </article>
                            )}
                        </div>

                        <form className="customer-chat-form" onSubmit={handleSubmit}>
                            <label htmlFor="customer-chat-input">Question</label>
                            <div className="customer-chat-compose">
                                <input
                                    ref={inputRef}
                                    id="customer-chat-input"
                                    type="text"
                                    maxLength={4000}
                                    value={draft}
                                    onChange={(event) => setDraft(event.target.value)}
                                    placeholder="Ask a question"
                                    autoComplete="off"
                                    disabled={isSubmitting}
                                />
                                <button
                                    type="submit"
                                    disabled={!draft.trim() || isSubmitting}
                                >
                                    {isSubmitting ? "Sending..." : "Send"}
                                </button>
                            </div>
                        </form>
                    </section>
                </div>
            )}
        </>
    );
}
