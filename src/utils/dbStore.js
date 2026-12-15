const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');

const DATA_DIR = path.join(__dirname, '../../data/collections');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

mongoose.set('autoIndex', false);

const MODEL_NAMES = {
  attendance: 'Attendance',
  auditLogs: 'AuditLog',
  departments: 'Department',
  designations: 'Designation',
  documents: 'Document',
  employees: 'Employee',
  holidays: 'Holiday',
  leaveBalances: 'LeaveBalance',
  leavePolicies: 'LeavePolicy',
  leaveRequests: 'LeaveRequest',
  meetings: 'Meeting',
  notifications: 'Notification',
  overtimes: 'Overtime',
  resignations: 'Resignation',
  salaryRecords: 'SalaryRecord',
  schedules: 'Schedule',
  settings: 'Setting',
  shifts: 'Shift',
  tasks: 'Task',
  users: 'User',
  workCategories: 'WorkCategory',
  workCounts: 'WorkCount',
  workUpdates: 'WorkUpdate'
};

let mongoConnected = false;
const collections = {};

class Collection {
  constructor(name) {
    this.name = name;
    this.filePath = path.join(DATA_DIR, `${name}.json`);
    this.mongoModelName = MODEL_NAMES[name];
    if (!fs.existsSync(this.filePath)) {
      fs.writeFileSync(this.filePath, JSON.stringify([], null, 2), 'utf-8');
    }
  }

  _mongoCollection() {
    if (!this.mongoModelName || !mongoose.models[this.mongoModelName]) {
      throw new Error(`No MongoDB model registered for collection "${this.name}"`);
    }

    const database = mongoose.connection.db;
    if (!database) {
      throw new Error('MongoDB is marked connected but its database is unavailable');
    }

    return database.collection(mongoose.models[this.mongoModelName].collection.collectionName);
  }

  _read() {
    const data = fs.readFileSync(this.filePath, 'utf-8');
    return JSON.parse(data || '[]');
  }

  _write(data) {
    fs.writeFileSync(this.filePath, JSON.stringify(data, null, 2), 'utf-8');
  }

  find(query = {}) {
    if (mongoConnected) {
      return this._mongoCollection().find(query).toArray();
    }

    let items = this._read();
    if (Object.keys(query).length === 0) return items;

    return items.filter(item => {
      for (const key of Object.keys(query)) {
        if (query[key] !== undefined && item[key] !== query[key]) {
          return false;
        }
      }
      return true;
    });
  }

  findOne(query = {}) {
    if (mongoConnected) {
      return this._mongoCollection().findOne(query);
    }

    const results = this.find(query);
    return results.length > 0 ? results[0] : null;
  }

  findById(id) {
    if (mongoConnected) {
      return this._mongoCollection().findOne({ $or: [{ _id: id }, { id }] });
    }

    const items = this._read();
    return items.find(item => item._id === id || item.id === id) || null;
  }

  create(doc) {
    const newDoc = {
      _id: doc._id || crypto.randomUUID(),
      ...doc,
      createdAt: doc.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    if (mongoConnected) {
      return this._mongoCollection().insertOne(newDoc).then(() => newDoc);
    }

    const items = this._read();
    items.push(newDoc);
    this._write(items);
    return newDoc;
  }

  insertMany(docs) {
    if (mongoConnected) {
      if (docs.length === 0) return Promise.resolve([]);
      return this._mongoCollection().insertMany(docs).then(() => docs);
    }

    return docs.map(d => this.create(d));
  }

  findByIdAndUpdate(id, updateData, options = { new: true }) {
    if (mongoConnected) {
      return (async () => {
        const collection = this._mongoCollection();
        const item = await collection.findOne({ $or: [{ _id: id }, { id }] });
        if (!item) return null;

        await collection.updateOne(
          { _id: item._id },
          { $set: { ...updateData, updatedAt: new Date().toISOString() } }
        );
        return options.new === false
          ? item
          : collection.findOne({ _id: item._id });
      })();
    }

    const items = this._read();
    const index = items.findIndex(item => item._id === id || item.id === id);
    if (index === -1) return null;

    items[index] = {
      ...items[index],
      ...updateData,
      updatedAt: new Date().toISOString()
    };
    this._write(items);
    return items[index];
  }

  updateOne(query, updateData) {
    if (mongoConnected) {
      return (async () => {
        const collection = this._mongoCollection();
        const item = await collection.findOne(query);
        if (!item) return null;

        await collection.updateOne(
          { _id: item._id },
          { $set: { ...updateData, updatedAt: new Date().toISOString() } }
        );
        return collection.findOne({ _id: item._id });
      })();
    }

    const item = this.findOne(query);
    if (!item) return null;
    return this.findByIdAndUpdate(item._id, updateData);
  }

  findByIdAndDelete(id) {
    if (mongoConnected) {
      return (async () => {
        const collection = this._mongoCollection();
        const item = await collection.findOne({ $or: [{ _id: id }, { id }] });
        if (!item) return null;
        await collection.deleteOne({ _id: item._id });
        return item;
      })();
    }

    let items = this._read();
    const item = items.find(i => i._id === id || i.id === id);
    if (!item) return null;
    items = items.filter(i => i._id !== id && i.id !== id);
    this._write(items);
    return item;
  }

  countDocuments(query = {}) {
    if (mongoConnected) {
      return this._mongoCollection().countDocuments(query);
    }

    return this.find(query).length;
  }

  async migrateToMongo() {
    const collection = this._mongoCollection();
    if (await collection.countDocuments() > 0 || !fs.existsSync(this.filePath)) {
      return 0;
    }

    const items = this._read();
    if (!Array.isArray(items)) {
      throw new Error(`Expected an array in ${this.filePath}`);
    }
    if (items.length === 0) return 0;

    await collection.insertMany(items);
    return items.length;
  }
}

const getCollection = (name) => {
  if (!collections[name]) {
    collections[name] = new Collection(name);
  }
  return collections[name];
};

const setMongoConnected = (connected) => {
  mongoConnected = connected;
};

const getDatabaseMode = () => mongoConnected ? 'mongodb' : 'json-fallback';

const migrateExistingData = async () => {
  let migratedDocuments = 0;
  for (const collection of Object.values(collections)) {
    const count = await collection.migrateToMongo();
    migratedDocuments += count;
    if (count > 0) {
      console.log(`[Database] Migrated ${count} documents from ${collection.name}.json`);
    }
  }
  return migratedDocuments;
};

module.exports = { getCollection, getDatabaseMode, migrateExistingData, setMongoConnected };
