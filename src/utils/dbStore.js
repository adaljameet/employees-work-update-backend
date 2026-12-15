const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, '../../data/collections');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

class Collection {
  constructor(name) {
    this.name = name;
    this.filePath = path.join(DATA_DIR, `${name}.json`);
    if (!fs.existsSync(this.filePath)) {
      fs.writeFileSync(this.filePath, JSON.stringify([], null, 2), 'utf-8');
    }
  }

  _read() {
    try {
      const data = fs.readFileSync(this.filePath, 'utf-8');
      return JSON.parse(data || '[]');
    } catch {
      return [];
    }
  }

  _write(data) {
    fs.writeFileSync(this.filePath, JSON.stringify(data, null, 2), 'utf-8');
  }

  find(query = {}) {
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
    const results = this.find(query);
    return results.length > 0 ? results[0] : null;
  }

  findById(id) {
    const items = this._read();
    return items.find(item => item._id === id || item.id === id) || null;
  }

  create(doc) {
    const items = this._read();
    const newDoc = {
      _id: doc._id || crypto.randomUUID(),
      ...doc,
      createdAt: doc.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    items.push(newDoc);
    this._write(items);
    return newDoc;
  }

  insertMany(docs) {
    return docs.map(d => this.create(d));
  }

  findByIdAndUpdate(id, updateData, options = { new: true }) {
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
    const item = this.findOne(query);
    if (!item) return null;
    return this.findByIdAndUpdate(item._id, updateData);
  }

  findByIdAndDelete(id) {
    let items = this._read();
    const item = items.find(i => i._id === id || i.id === id);
    if (!item) return null;
    items = items.filter(i => i._id !== id && i.id !== id);
    this._write(items);
    return item;
  }

  countDocuments(query = {}) {
    return this.find(query).length;
  }
}

const collections = {};
const getCollection = (name) => {
  if (!collections[name]) {
    collections[name] = new Collection(name);
  }
  return collections[name];
};

module.exports = { getCollection };
