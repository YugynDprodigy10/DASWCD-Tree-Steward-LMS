import { apiRequest } from "../api/client.js";

// moves a lesson, quiz or announcement one place up or down in its module
export function movePage(user, pageId, direction) {
  return apiRequest(user, `/pages/${pageId}/move`, "POST", { direction });
}
