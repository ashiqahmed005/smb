"use strict";
/**
 * MiniBank Domain - Core Business Rules and Invariants
 *
 * This package contains pure business logic with NO I/O dependencies.
 * All functions are synchronous, deterministic, and trivially testable.
 *
 * Business Rules (BR-01 through BR-15) are enforced here.
 */
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
// Re-export all domain modules
__exportStar(require("./brands"), exports);
__exportStar(require("./money"), exports);
__exportStar(require("./customer"), exports);
__exportStar(require("./account"), exports);
__exportStar(require("./transaction"), exports);
__exportStar(require("./ledger"), exports);
__exportStar(require("./certification"), exports);
__exportStar(require("./idempotency"), exports);
__exportStar(require("./errors"), exports);
__exportStar(require("./guards"), exports);
//# sourceMappingURL=index.js.map