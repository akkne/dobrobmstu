const admin = db.getSiblingDB("admin");
if (!admin.runCommand({ hello: 1 }).setName) {
  assert.commandWorked(admin.runCommand({
    replSetInitiate: { _id: "messenger", members: [{ _id: 0, host: "messenger-mongo:27017" }] }
  }));
}
assert.soon(() => admin.runCommand({ hello: 1 }).isWritablePrimary, "primary election timed out", 60000);
const messenger = db.getSiblingDB("messenger");
if (!messenger.getUser("messenger")) {
  messenger.createUser({
    user: "messenger",
    pwd: process.env.MESSENGER_DB_PASSWORD,
    roles: [{ role: "readWrite", db: messenger.getName() }]
  });
}
