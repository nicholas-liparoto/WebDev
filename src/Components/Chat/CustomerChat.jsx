import { useEffect, useRef, useState } from "react";

export default function CustomerChat() {
    const [isOpen, setIsOpen] = useState(false);
    const [draft, setDraft] = useState("");
    const [messages, setMessages] = useState([]);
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

    function handleSubmit(event) {
        event.preventDefault();
        const message = draft.trim();
        if (!message) {
            return;
        }

        setMessages((currentMessages) => [
            ...currentMessages,
            { id: crypto.randomUUID(), text: message }
        ]);
        setDraft("");
        inputRef.current?.focus();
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
                                <h2 id="customer-chat-title">Chat prototype</h2>
                            </div>
                            <button
                                className="customer-chat-close"
                                type="button"
                                aria-label="Close chat"
                                onClick={handleClose}
                            >
                                <span aria-hidden="true">&times;</span>
                            </button>
                        </header>

                        <p className="customer-chat-notice" role="status">
                            Chat isn’t connected yet. No replies are available, and messages
                            stay only in this page.
                        </p>

                        <div
                            className="customer-chat-conversation"
                            aria-label="Local message preview, not sent"
                            aria-live="polite"
                        >
                            <div className="customer-chat-welcome">
                                <strong>Welcome!</strong>
                                <p>
                                    Try the chat controls below. Your text appears here as a
                                    local preview only; it is not sent to anyone.
                                </p>
                            </div>
                            {messages.length > 0 && (
                                <div className="customer-chat-messages">
                                    {messages.map((message) => (
                                        <article className="customer-chat-message" key={message.id}>
                                            <span>You · local only</span>
                                            <p>{message.text}</p>
                                        </article>
                                    ))}
                                </div>
                            )}
                        </div>

                        <form className="customer-chat-form" onSubmit={handleSubmit}>
                            <label htmlFor="customer-chat-input">Message preview</label>
                            <div className="customer-chat-compose">
                                <input
                                    ref={inputRef}
                                    id="customer-chat-input"
                                    type="text"
                                    value={draft}
                                    onChange={(event) => setDraft(event.target.value)}
                                    placeholder="Type a local message"
                                    autoComplete="off"
                                />
                                <button type="submit" disabled={!draft.trim()}>
                                    Send
                                </button>
                            </div>
                        </form>
                    </section>
                </div>
            )}
        </>
    );
}
