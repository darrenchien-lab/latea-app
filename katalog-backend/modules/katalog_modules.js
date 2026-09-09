'use strict'
const fs = require('fs');
const path = require('path');
const lib = require('../DatabaseLibrary');

const getAllProducts = async (parameter) => {
  let sql = fs.readFileSync(path.resolve(__dirname, '../sql/products/get_products.sql')).toString();
  let response = await lib.executeSQLPromise(sql, [parameter.search, parameter.kategori_id]);
  return response.rows;
};

const addProduct = async (parameter) => {
  let sql = fs.readFileSync(path.resolve(__dirname, '../sql/products/insert_product.sql')).toString();
  let response = await lib.executeSQLPromise(sql, [parameter.nama, parameter.harga, parameter.stok, parameter.deskripsi, parameter.kategori_id]);
  return response.rows[0];
};

const updateProduct = async (parameter) => {
  let sql = fs.readFileSync(path.resolve(__dirname, '../sql/products/update_product.sql')).toString();
  let response = await lib.executeSQLPromise(sql, [parameter.nama, parameter.harga, parameter.stok, parameter.deskripsi, parameter.kategori_id, parameter.id]);
  return response.rows[0];
};

const deleteProduct = async (parameter) => {
  let sql = fs.readFileSync(path.resolve(__dirname, '../sql/products/delete_product.sql')).toString();
  let response = await lib.executeSQLPromise(sql, [parameter.id]);
  return response.rows[0];
};

const getAllCategories = async () => {
  let sql = fs.readFileSync(path.resolve(__dirname, '../sql/categories/get_categories.sql')).toString();
  let response = await lib.executeSQLPromise(sql, []);
  return response.rows;
};

const addCategory = async (parameter) => {
  let sql = fs.readFileSync(path.resolve(__dirname, '../sql/categories/insert_category.sql')).toString();
  let response = await lib.executeSQLPromise(sql, [parameter.nama, parameter.perlu_dapur]);
  return response.rows[0];
};

const updateCategoryPerluDapur = async (parameter) => {
  let sql = fs.readFileSync(path.resolve(__dirname, '../sql/categories/update_category_perlu_dapur.sql')).toString();
  let response = await lib.executeSQLPromise(sql, [parameter.id, parameter.perlu_dapur]);
  return response.rows[0];
};

// 1 pesanan = 1 baris orders + banyak baris order_items, harus atomik biar
// gak ada pesanan yang kesimpen tapi itemnya cuma sebagian
const createOrder = async ({ nama_customer, no_whatsapp, items }) => {
  const insertOrderSql = fs.readFileSync(path.resolve(__dirname, '../sql/orders/insert_order.sql')).toString();
  const insertItemSql = fs.readFileSync(path.resolve(__dirname, '../sql/orders/insert_order_item.sql')).toString();

  return lib.executeTransaction(async (client) => {
    const orderResult = await client.query(insertOrderSql, [nama_customer, no_whatsapp]);
    const order = orderResult.rows[0];

    const insertedItems = [];
    for (const item of items) {
      const itemResult = await client.query(insertItemSql, [
        order.id,
        item.nama_produk,
        item.harga_satuan,
        item.qty,
        item.catatan || null,
        item.perlu_dapur !== false,
      ]);
      insertedItems.push(itemResult.rows[0]);
    }

    return { ...order, items: insertedItems };
  });
};

const getAllOrders = async () => {
  let sql = fs.readFileSync(path.resolve(__dirname, '../sql/orders/get_orders.sql')).toString();
  let response = await lib.executeSQLPromise(sql, []);
  return response.rows;
};

const getOrderById = async (id) => {
  let sql = fs.readFileSync(path.resolve(__dirname, '../sql/orders/get_order_by_id.sql')).toString();
  let response = await lib.executeSQLPromise(sql, [id]);
  return response.rows[0];
};

const getOrderStatusForCustomer = async ({ id, no_whatsapp }) => {
  let sql = fs.readFileSync(path.resolve(__dirname, '../sql/orders/get_order_status_for_customer.sql')).toString();
  let response = await lib.executeSQLPromise(sql, [id, no_whatsapp]);
  return response.rows[0];
};

const getDapurQueue = async () => {
  let sql = fs.readFileSync(path.resolve(__dirname, '../sql/orders/get_dapur_queue.sql')).toString();
  let response = await lib.executeSQLPromise(sql, []);
  return response.rows;
};

const getDapurHistory = async () => {
  let sql = fs.readFileSync(path.resolve(__dirname, '../sql/orders/get_dapur_history.sql')).toString();
  let response = await lib.executeSQLPromise(sql, []);
  return response.rows;
};

const updateOrderStatus = async ({ id, status, reason }) => {
  let sql = fs.readFileSync(path.resolve(__dirname, '../sql/orders/update_order_status.sql')).toString();
  let response = await lib.executeSQLPromise(sql, [id, status, reason || null]);
  return response.rows[0];
};

const updateBuktiBayar = async ({ id, buktiPath, buktiHash }) => {
  let sql = fs.readFileSync(path.resolve(__dirname, '../sql/orders/update_bukti_bayar.sql')).toString();
  let response = await lib.executeSQLPromise(sql, [id, buktiPath, buktiHash]);
  return response.rows[0];
};

const getSetting = async (key) => {
  let sql = fs.readFileSync(path.resolve(__dirname, '../sql/settings/get_setting.sql')).toString();
  let response = await lib.executeSQLPromise(sql, [key]);
  return response.rows[0]?.value ?? null;
};

const setSetting = async (key, value) => {
  let sql = fs.readFileSync(path.resolve(__dirname, '../sql/settings/upsert_setting.sql')).toString();
  let response = await lib.executeSQLPromise(sql, [key, value]);
  return response.rows[0];
};

module.exports = {
  getAllProducts,
  addProduct,
  updateProduct,
  deleteProduct,
  getAllCategories,
  addCategory,
  updateCategoryPerluDapur,
  createOrder,
  getAllOrders,
  getOrderById,
  getOrderStatusForCustomer,
  getDapurQueue,
  getDapurHistory,
  updateOrderStatus,
  updateBuktiBayar,
  getSetting,
  setSetting,
};
