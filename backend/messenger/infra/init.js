const admin = db.getSiblingDB("admin");
if (!admin.runCommand({ hello: 1 }).setName) {
  const result = admin.runCommand({
    replSetInitiate: { _id: "messenger", members: [{ _id: 0, host: "messenger-mongo:27017" }] }
  });
  if (!result.ok && result.codeName !== "AlreadyInitialized") throw new Error(result.errmsg);
}
const deadline = Date.now() + 60000;
while (!admin.runCommand({ hello: 1 }).isWritablePrimary) {
  if (Date.now() >= deadline) throw new Error("primary election timed out");
  sleep(500);
}
const messenger = db.getSiblingDB("messenger");
if (!messenger.getUser("messenger")) {
  messenger.createUser({
    user: "messenger",
    pwd: process.env.MESSENGER_DB_PASSWORD,
    roles: [{ role: "readWrite", db: messenger.getName() }]
  });
}
