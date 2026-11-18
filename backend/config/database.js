const mongoose = require("mongoose");
const dns = require("node:dns");

function getMongoOptions(env = process.env) {
  const host = env.MONGODB_PROXY_HOST?.trim();
  const port = env.MONGODB_PROXY_PORT;
  const username = env.MONGODB_PROXY_USERNAME;
  const password = env.MONGODB_PROXY_PASSWORD;

  if (!host) {
    if (port || username || password) {
      throw new Error("Set MONGODB_PROXY_HOST when configuring a MongoDB proxy.");
    }
    return {};
  }

  if (host.includes("://")) {
    throw new Error("MONGODB_PROXY_HOST must be a hostname or IP address, without a URL scheme.");
  }

  const proxyPort = port === undefined || port === "" ? 1080 : Number(port);
  if (!Number.isInteger(proxyPort) || proxyPort < 1 || proxyPort > 65535) {
    throw new Error("MONGODB_PROXY_PORT must be an integer between 1 and 65535.");
  }
  if (Boolean(username) !== Boolean(password)) {
    throw new Error("Set both MONGODB_PROXY_USERNAME and MONGODB_PROXY_PASSWORD for proxy authentication.");
  }

  return {
    proxyHost: host,
    proxyPort,
    ...(username ? { proxyUsername: username, proxyPassword: password } : {}),
  };
}

async function connectMongoDB() {
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI is required. Set it in backend/.env.");
  }
  const dnsServers = process.env.MONGODB_DNS_SERVERS;
  if (dnsServers?.trim()) {
    const servers = dnsServers.split(",").map((server) => server.trim());
    try {
      dns.setServers(servers);
    } catch {
      throw new Error("MONGODB_DNS_SERVERS must contain comma-separated DNS server IP addresses.");
    }
  }
  return mongoose.connect(process.env.MONGODB_URI, getMongoOptions());
}

module.exports = { connectMongoDB, getMongoOptions };
