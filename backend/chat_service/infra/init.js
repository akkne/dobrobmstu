const admin = db.getSiblingDB("admin");
if (!admin.runCommand({ hello: 1 }).setName) {
  admin.runCommand({
    replSetInitiate: { _id: "livechat", members: [{ _id: 0, host: "live-mongo:27017" }] }
  });
}
const deadline = Date.now() + 60000;
while (!admin.runCommand({ hello: 1 }).isWritablePrimary) {
  if (Date.now() >= deadline) throw new Error("Chat replica set did not elect a primary");
  sleep(500);
}
const chat = db.getSiblingDB("live_lecture_chat");
if (!chat.getUser("live_chat")) {
  chat.createUser({ user: "live_chat", pwd: process.env.LIVE_CHAT_PASSWORD, roles: [{ role: "readWrite", db: chat.getName() }] });
}
