import { useEffect, useRef } from "react";

/** Dialog shell shared by the employee editors: focuses itself, closes on Escape or a backdrop click. */
export default function Modal({ titleId, wide = false, onClose, children }) {
    const dialogRef = useRef(null);

    useEffect(() => {
        dialogRef.current?.focus();
        const onKey = (e) => e.key === "Escape" && onClose();
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [onClose]);

    return (
        <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
            <div
                className={`modal${wide ? " modal--wide" : ""}`}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                tabIndex={-1}
                ref={dialogRef}
            >
                {children}
            </div>
        </div>
    );
}
